-- Professional notification preferences. New categories are opt-in.
CREATE TABLE auth_private.notification_preferences (
 user_id uuid NOT NULL REFERENCES app.users(id),
 kind text NOT NULL CHECK(kind IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN')),
 enabled boolean NOT NULL DEFAULT false,
 PRIMARY KEY(user_id,kind)
);
ALTER TABLE auth_private.notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.notification_preferences FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.notification_preferences TO acolira_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON auth_private.notification_preferences FROM PUBLIC,acolira_app;

CREATE FUNCTION auth_api.notification_preferences() RETURNS TABLE(kind text,enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT k,coalesce(p.enabled,false) FROM unnest(ARRAY['LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN']) k
 LEFT JOIN auth_private.notification_preferences p ON p.user_id=app.current_user_id() AND p.kind=k
 WHERE app.is_active_actor('PSYCHOLOGIST')
$$;
CREATE FUNCTION auth_api.set_notification_preference(p_kind text,p_enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_enabled IS NULL
  OR p_kind NOT IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN') THEN RETURN false; END IF;
 INSERT INTO auth_private.notification_preferences(user_id,kind,enabled)
 VALUES(app.current_user_id(),p_kind,p_enabled)
 ON CONFLICT(user_id,kind) DO UPDATE SET enabled=EXCLUDED.enabled;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION auth_api.notification_preferences(),auth_api.set_notification_preference(text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.notification_preferences(),auth_api.set_notification_preference(text,boolean) TO acolira_app;
CREATE TABLE auth_private.professional_notifications (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES app.users(id),
 kind text NOT NULL CHECK(kind IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN')),
 resource_id uuid NOT NULL,relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),
 bucket timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),read_at timestamptz,
 UNIQUE(user_id,kind,relationship_id,bucket)
);
CREATE INDEX professional_notifications_user ON auth_private.professional_notifications(user_id,created_at DESC,id DESC);
CREATE TABLE auth_private.professional_push_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),notice_id uuid NOT NULL REFERENCES auth_private.professional_notifications(id) ON DELETE CASCADE,
 device_id uuid NOT NULL REFERENCES auth_private.push_devices(id),user_id uuid NOT NULL REFERENCES app.users(id),
 session_id uuid NOT NULL REFERENCES app.sessions(id),token_hash text NOT NULL,
 available_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 100),ticket text CHECK(length(ticket)<=256),finished_at timestamptz,
 UNIQUE(device_id,notice_id)
);
CREATE INDEX professional_push_pending ON auth_private.professional_push_outbox(available_at) WHERE finished_at IS NULL;
ALTER TABLE auth_private.professional_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.professional_notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE auth_private.professional_push_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.professional_push_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.professional_notifications TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY migration_owner ON auth_private.professional_push_outbox TO acolira_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON auth_private.professional_notifications,auth_private.professional_push_outbox FROM PUBLIC,acolira_app;

CREATE FUNCTION auth_private.professional_notice_visible(p_id uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE n auth_private.professional_notifications%ROWTYPE;patient uuid;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 SELECT * INTO n FROM auth_private.professional_notifications WHERE id=p_id AND user_id=app.current_user_id();
 IF NOT FOUND OR NOT EXISTS(SELECT 1 FROM auth_private.notification_preferences WHERE user_id=n.user_id AND kind=n.kind AND enabled) THEN RETURN false; END IF;
 SELECT patient_id INTO patient FROM app.psychologist_patient_relationships WHERE id=n.relationship_id AND psychologist_id=n.user_id AND status='ACTIVE';
 IF patient IS NULL OR NOT app.can_access_patient(patient) THEN RETURN false; END IF;
 IF n.kind='LINK_ACCEPTED' THEN
  RETURN EXISTS(SELECT 1 FROM app.invitations WHERE id=n.resource_id AND psychologist_id=n.user_id AND accepted_patient_id=patient AND status='ACCEPTED');
 ELSIF n.kind='ACTIVITY_COMPLETED' THEN
  RETURN app.tool_professional_access(n.user_id) AND EXISTS(
   SELECT 1 FROM app.tool_sessions s JOIN app.patient_tool_assignments a ON a.id=s.assignment_id
   WHERE s.id=n.resource_id AND s.status='COMPLETED' AND s.patient_id=patient
   AND a.relationship_id=n.relationship_id AND a.psychologist_id=n.user_id AND a.patient_id=patient AND a.status<>'CANCELLED');
 ELSE
  RETURN billing_api.has_feature(n.user_id,'ADVANCED_REPORTS') AND EXISTS(
   SELECT 1 FROM app.care_goal_observations o JOIN app.care_goals g ON g.id=o.goal_id
   WHERE o.id=n.resource_id AND o.checkin_date IS NOT NULL AND g.relationship_id=n.relationship_id
   AND g.patient_id=patient AND g.psychologist_id=n.user_id AND g.status='ACTIVE');
 END IF;
END $$;
REVOKE ALL ON FUNCTION auth_private.professional_notice_visible(uuid) FROM PUBLIC,acolira_app;

CREATE FUNCTION auth_private.queue_professional_notice() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE recipient uuid;relationship uuid;event_kind text;notice uuid;available timestamptz:=now();group_time timestamptz:=date_trunc('hour',now());
BEGIN
 IF TG_TABLE_NAME='invitations' THEN
  IF NEW.status<>'ACCEPTED' OR OLD.status='ACCEPTED' OR NEW.invitation_type<>'PATIENT' THEN RETURN NEW; END IF;
  SELECT r.psychologist_id,r.id INTO recipient,relationship FROM app.psychologist_patient_relationships r
   WHERE r.psychologist_id=NEW.psychologist_id AND r.patient_id=NEW.accepted_patient_id AND r.status='ACTIVE';
  event_kind:='LINK_ACCEPTED';group_time:='epoch';
 ELSIF TG_TABLE_NAME='tool_sessions' THEN
  IF NEW.status<>'COMPLETED' OR OLD.status='COMPLETED' OR NEW.assignment_id IS NULL THEN RETURN NEW; END IF;
  SELECT a.psychologist_id,a.relationship_id INTO recipient,relationship FROM app.patient_tool_assignments a WHERE a.id=NEW.assignment_id AND a.patient_id=NEW.patient_id;
  event_kind:='ACTIVITY_COMPLETED';available:=now()+interval '5 minutes';
 ELSE
  IF NEW.checkin_date IS NULL THEN RETURN NEW; END IF;
  SELECT g.psychologist_id,g.relationship_id INTO recipient,relationship FROM app.care_goals g WHERE g.id=NEW.goal_id AND g.status='ACTIVE';
  event_kind:='GOAL_CHECKIN';available:=now()+interval '5 minutes';
 END IF;
 IF recipient IS NULL OR NOT EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r JOIN app.users u ON u.id=r.psychologist_id
   WHERE r.id=relationship AND r.status='ACTIVE' AND u.status='ACTIVE')
 OR NOT EXISTS(SELECT 1 FROM auth_private.notification_preferences WHERE user_id=recipient AND kind=event_kind AND enabled) THEN RETURN NEW; END IF;
 INSERT INTO auth_private.professional_notifications(user_id,kind,resource_id,relationship_id,bucket)
 VALUES(recipient,event_kind,NEW.id,relationship,group_time)
 ON CONFLICT(user_id,kind,relationship_id,bucket) DO UPDATE SET resource_id=EXCLUDED.resource_id RETURNING id INTO notice;
 INSERT INTO auth_private.professional_push_outbox(notice_id,device_id,user_id,session_id,token_hash,available_at,expires_at)
 SELECT notice,d.id,d.user_id,d.session_id,d.token_hash,available,available+interval '24 hours'
 FROM auth_private.push_devices d JOIN app.sessions s ON s.id=d.session_id
 WHERE d.user_id=recipient AND d.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>now()
 ORDER BY d.registered_at DESC LIMIT 10 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION auth_private.queue_professional_notice() FROM PUBLIC,acolira_app;
CREATE CONSTRAINT TRIGGER queue_professional_link AFTER UPDATE ON app.invitations DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW WHEN(NEW.status='ACCEPTED' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION auth_private.queue_professional_notice();
CREATE TRIGGER queue_professional_completion AFTER UPDATE OF status ON app.tool_sessions
 FOR EACH ROW WHEN(NEW.status='COMPLETED' AND OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION auth_private.queue_professional_notice();
CREATE TRIGGER queue_professional_checkin AFTER INSERT ON app.care_goal_observations FOR EACH ROW EXECUTE FUNCTION auth_private.queue_professional_notice();
CREATE OR REPLACE FUNCTION auth_api.set_notification_preference(p_kind text,p_enabled boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_enabled IS NULL
  OR p_kind NOT IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN') THEN RETURN false; END IF;
 INSERT INTO auth_private.notification_preferences(user_id,kind,enabled)
 VALUES(app.current_user_id(),p_kind,p_enabled)
 ON CONFLICT(user_id,kind) DO UPDATE SET enabled=EXCLUDED.enabled;
 IF NOT p_enabled THEN
  UPDATE auth_private.professional_push_outbox q SET finished_at=now()
  FROM auth_private.professional_notifications n WHERE q.notice_id=n.id
   AND n.user_id=app.current_user_id() AND n.kind=p_kind AND q.finished_at IS NULL;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION auth_api.list_professional_notifications(p_before timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,kind text,created_at timestamptz,read_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT n.id,n.kind,n.created_at,n.read_at FROM auth_private.professional_notifications n
 WHERE n.user_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
 AND n.created_at>=now()-interval '30 days'
 AND (p_before IS NULL OR (n.created_at,n.id)<(p_before,p_before_id))
 AND auth_private.professional_notice_visible(n.id)
 ORDER BY n.created_at DESC,n.id DESC LIMIT 20
$$;
CREATE FUNCTION auth_api.read_professional_notification(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE auth_private.professional_notifications n SET read_at=coalesce(n.read_at,now())
 WHERE n.id=p_id AND n.user_id=app.current_user_id() AND auth_private.professional_notice_visible(n.id);
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION auth_api.list_professional_notifications(timestamptz,uuid),auth_api.read_professional_notification(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.list_professional_notifications(timestamptz,uuid),auth_api.read_professional_notification(uuid) TO acolira_app;

CREATE FUNCTION auth_api.claim_professional_push_notification()
RETURNS TABLE(id uuid,user_id uuid,installation_id uuid,token_encrypted jsonb,ticket text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.professional_push_outbox%ROWTYPE;device auth_private.push_devices%ROWTYPE;allowed boolean:=false;
 prior_user text:=current_setting('app.user_id',true);prior_role text:=current_setting('app.role',true);prior_session text:=current_setting('app.session_id',true);
BEGIN
 DELETE FROM auth_private.professional_notifications WHERE professional_notifications.id IN
  (SELECT n.id FROM auth_private.professional_notifications n WHERE n.created_at<now()-interval '30 days' LIMIT 100);
 DELETE FROM auth_private.professional_push_outbox WHERE professional_push_outbox.id IN
  (SELECT q.id FROM auth_private.professional_push_outbox q WHERE q.expires_at<now()-interval '7 days' LIMIT 100);
 SELECT q.* INTO job FROM auth_private.professional_push_outbox q
  WHERE q.finished_at IS NULL AND q.available_at<=now() ORDER BY q.available_at,q.id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN; END IF;
 IF job.expires_at<=now() OR job.attempts>=(CASE WHEN job.ticket IS NULL THEN 5 ELSE 96 END) THEN
  UPDATE auth_private.professional_push_outbox SET finished_at=now() WHERE professional_push_outbox.id=job.id;RETURN;
 END IF;
 SELECT d.* INTO device FROM auth_private.push_devices d JOIN app.sessions s ON s.id=d.session_id JOIN app.users u ON u.id=d.user_id
 WHERE d.id=job.device_id AND d.user_id=job.user_id AND d.session_id=job.session_id AND d.token_hash=job.token_hash
 AND d.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='ACTIVE' AND u.role='PSYCHOLOGIST'
 FOR SHARE OF d,s,u;
 IF device.id IS NOT NULL THEN
  PERFORM set_config('app.user_id',job.user_id::text,true),set_config('app.role','PSYCHOLOGIST',true),set_config('app.session_id',job.session_id::text,true);
  -- Hold the relationship and preference through provider handoff; revocation wins before a later claim.
  PERFORM 1 FROM app.psychologist_patient_relationships r JOIN auth_private.professional_notifications n ON n.relationship_id=r.id
   JOIN auth_private.notification_preferences p ON p.user_id=n.user_id AND p.kind=n.kind
   WHERE n.id=job.notice_id AND n.user_id=job.user_id AND r.psychologist_id=job.user_id FOR SHARE OF r,p;
  SELECT auth_private.professional_notice_visible(job.notice_id) INTO allowed;
 END IF;
 PERFORM set_config('app.user_id',coalesce(prior_user,''),true),set_config('app.role',coalesce(prior_role,''),true),set_config('app.session_id',coalesce(prior_session,''),true);
 IF NOT allowed THEN
  UPDATE auth_private.professional_push_outbox SET finished_at=now() WHERE professional_push_outbox.id=job.id;RETURN;
 END IF;
 UPDATE auth_private.professional_push_outbox SET attempts=attempts+1 WHERE professional_push_outbox.id=job.id;
 RETURN QUERY SELECT job.id,job.user_id,device.installation_id,device.token_encrypted,job.ticket;
END $$;
CREATE FUNCTION auth_api.finish_professional_push_notification(p_id uuid,p_result text,p_ticket text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.professional_push_outbox%ROWTYPE;
BEGIN
 IF p_result NOT IN ('TICKET','DELIVERED','RETRY','INVALID_DEVICE','FAILED') THEN RAISE EXCEPTION 'invalid push result'; END IF;
 SELECT * INTO job FROM auth_private.professional_push_outbox WHERE id=p_id AND finished_at IS NULL FOR UPDATE;
 IF job.id IS NULL THEN RETURN; END IF;
 IF p_result='INVALID_DEVICE' THEN
  UPDATE auth_private.push_devices SET revoked_at=now(),updated_at=now()
   WHERE id=job.device_id AND user_id=job.user_id AND session_id=job.session_id AND token_hash=job.token_hash;
 END IF;
 IF p_result='TICKET' THEN
  IF p_ticket IS NULL OR length(p_ticket) NOT BETWEEN 1 AND 256 THEN RAISE EXCEPTION 'invalid push ticket'; END IF;
  UPDATE auth_private.professional_push_outbox SET ticket=p_ticket,available_at=now()+interval '15 minutes',attempts=0 WHERE id=p_id;
 ELSIF p_result='RETRY' THEN
  UPDATE auth_private.professional_push_outbox SET available_at=now()+CASE WHEN ticket IS NOT NULL THEN interval '15 minutes' ELSE interval '30 seconds'*power(2,least(attempts,5)) END WHERE id=p_id;
 ELSE UPDATE auth_private.professional_push_outbox SET finished_at=now() WHERE id=p_id;
 END IF;
END $$;
CREATE FUNCTION auth_api.assert_professional_push_ready() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT count(*)=3 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='O'
 AND tgname IN ('queue_professional_link','queue_professional_completion','queue_professional_checkin')
 AND tgfoid='auth_private.queue_professional_notice()'::regprocedure
$$;
REVOKE ALL ON FUNCTION auth_api.claim_professional_push_notification(),auth_api.finish_professional_push_notification(uuid,text,text),auth_api.assert_professional_push_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.claim_professional_push_notification(),auth_api.finish_professional_push_notification(uuid,text,text),auth_api.assert_professional_push_ready() TO acolira_app;
