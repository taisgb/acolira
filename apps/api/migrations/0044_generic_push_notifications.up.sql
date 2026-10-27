-- Generic transactional push only. No clinical payload is stored or sent.
CREATE TABLE auth_private.push_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 device_id uuid NOT NULL REFERENCES auth_private.push_devices(id),
 user_id uuid NOT NULL REFERENCES app.users(id),
 session_id uuid NOT NULL REFERENCES app.sessions(id),
 token_hash text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('GOAL','ACTIVITY','INVITATION')),
 resource_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 available_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 100),
 ticket text CHECK(length(ticket)<=256),
 finished_at timestamptz,
 UNIQUE(device_id,kind,resource_id)
);
CREATE INDEX push_outbox_pending ON auth_private.push_outbox(available_at) WHERE finished_at IS NULL;
ALTER TABLE auth_private.push_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.push_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.push_outbox TO acolira_migrator USING(true) WITH CHECK(true);
REVOKE ALL ON auth_private.push_outbox FROM PUBLIC,acolira_app;

CREATE FUNCTION auth_private.queue_generic_push() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE recipient uuid; event_kind text; available timestamptz:=now();
BEGIN
 IF TG_TABLE_NAME='care_goals' THEN
  IF NEW.status<>'PROPOSED' THEN RETURN NEW; END IF;
  recipient:=NEW.patient_id;event_kind:='GOAL';
 ELSIF TG_TABLE_NAME='patient_tool_assignments' THEN
  IF NEW.status<>'ACTIVE' THEN RETURN NEW; END IF;
  recipient:=NEW.patient_id;event_kind:='ACTIVITY';available:=greatest(now(),NEW.available_from);
 ELSE
  IF NEW.status<>'PENDING' THEN RETURN NEW; END IF;
  SELECT u.id INTO recipient FROM app.users u WHERE u.email=NEW.email AND u.role='PATIENT' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL;
  event_kind:='INVITATION';
 END IF;
 IF recipient IS NULL THEN RETURN NEW; END IF;
 INSERT INTO auth_private.push_outbox(device_id,user_id,session_id,token_hash,kind,resource_id,available_at,expires_at)
 SELECT d.id,d.user_id,d.session_id,d.token_hash,event_kind,NEW.id,available,available+interval '24 hours'
 FROM auth_private.push_devices d JOIN app.sessions s ON s.id=d.session_id JOIN app.users u ON u.id=d.user_id
 WHERE d.user_id=recipient AND d.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='ACTIVE'
 ORDER BY d.registered_at DESC LIMIT 10 ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
CREATE TRIGGER queue_goal_push AFTER INSERT ON app.care_goals FOR EACH ROW EXECUTE FUNCTION auth_private.queue_generic_push();
CREATE TRIGGER queue_activity_push AFTER INSERT ON app.patient_tool_assignments FOR EACH ROW EXECUTE FUNCTION auth_private.queue_generic_push();
CREATE TRIGGER queue_invitation_push AFTER INSERT ON app.invitations FOR EACH ROW EXECUTE FUNCTION auth_private.queue_generic_push();
REVOKE ALL ON FUNCTION auth_private.queue_generic_push() FROM PUBLIC,acolira_app;

CREATE FUNCTION auth_api.claim_push_notification()
RETURNS TABLE(id uuid,user_id uuid,installation_id uuid,token_encrypted jsonb,ticket text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.push_outbox%ROWTYPE; device auth_private.push_devices%ROWTYPE; valid boolean:=false; previous_user text:=current_setting('app.user_id',true); previous_role text:=current_setting('app.role',true); previous_session text:=current_setting('app.session_id',true);
BEGIN
 -- Bounded retention, without touching patient records.
 DELETE FROM auth_private.push_outbox WHERE push_outbox.id IN (SELECT q.id FROM auth_private.push_outbox q WHERE q.expires_at<now()-interval '7 days' LIMIT 100);
 SELECT q.* INTO job FROM auth_private.push_outbox q WHERE q.finished_at IS NULL AND q.available_at<=now()
 ORDER BY q.available_at,q.id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF job.id IS NULL THEN RETURN; END IF;
 IF job.expires_at<=now() OR job.attempts>=(CASE WHEN job.ticket IS NULL THEN 5 ELSE 96 END) THEN
  UPDATE auth_private.push_outbox SET finished_at=now() WHERE push_outbox.id=job.id;RETURN;
 END IF;
 -- Lock device and live account/session through provider handoff, preventing reassignment during send.
 SELECT d.* INTO device FROM auth_private.push_devices d JOIN app.sessions s ON s.id=d.session_id JOIN app.users u ON u.id=d.user_id
 WHERE d.id=job.device_id AND d.user_id=job.user_id AND d.session_id=job.session_id AND d.token_hash=job.token_hash
 AND d.revoked_at IS NULL AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='ACTIVE' AND u.role='PATIENT'
 FOR SHARE OF d,s,u;
 IF device.id IS NOT NULL THEN
  -- Evaluate existing entitlements as the verified recipient, never from caller input.
  PERFORM set_config('app.user_id',job.user_id::text,true),set_config('app.role','PATIENT',true),set_config('app.session_id',job.session_id::text,true);
  IF job.kind='GOAL' THEN
   SELECT EXISTS(SELECT 1 FROM app.care_goals g JOIN app.psychologist_patient_relationships r ON r.id=g.relationship_id JOIN app.users p ON p.id=g.psychologist_id
    WHERE g.id=job.resource_id AND g.patient_id=job.user_id AND g.status='PROPOSED' AND billing_api.has_feature(g.psychologist_id,'ADVANCED_REPORTS') AND r.status='ACTIVE' AND r.patient_id=g.patient_id AND r.psychologist_id=g.psychologist_id AND p.status='ACTIVE') INTO valid;
  ELSIF job.kind='ACTIVITY' THEN
   SELECT EXISTS(SELECT 1 FROM app.patient_tool_assignments a JOIN app.psychologist_patient_relationships r ON r.id=a.relationship_id JOIN app.users p ON p.id=a.psychologist_id
    WHERE a.id=job.resource_id AND a.patient_id=job.user_id AND a.status='ACTIVE' AND app.tool_professional_access(a.psychologist_id) AND a.available_from<=now() AND (a.available_until IS NULL OR a.available_until>now()) AND r.status='ACTIVE' AND r.patient_id=a.patient_id AND r.psychologist_id=a.psychologist_id AND p.status='ACTIVE') INTO valid;
  ELSE
   SELECT EXISTS(SELECT 1 FROM app.invitations i JOIN app.users u ON u.email=i.email JOIN app.users p ON p.id=i.psychologist_id
    WHERE i.id=job.resource_id AND u.id=job.user_id AND u.email_verified_at IS NOT NULL AND i.status='PENDING' AND i.expires_at>now() AND p.status='ACTIVE' AND app.psychologist_has_access(i.psychologist_id)) INTO valid;
  END IF;
 END IF;
 PERFORM set_config('app.user_id',coalesce(previous_user,''),true),set_config('app.role',coalesce(previous_role,''),true),set_config('app.session_id',coalesce(previous_session,''),true);
 IF NOT valid THEN UPDATE auth_private.push_outbox SET finished_at=now() WHERE push_outbox.id=job.id;RETURN; END IF;
 UPDATE auth_private.push_outbox SET attempts=attempts+1 WHERE push_outbox.id=job.id;
 RETURN QUERY SELECT job.id,job.user_id,device.installation_id,device.token_encrypted,job.ticket;
END $$;

CREATE FUNCTION auth_api.finish_push_notification(p_id uuid,p_result text,p_ticket text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.push_outbox%ROWTYPE;
BEGIN
 IF p_result NOT IN ('TICKET','DELIVERED','RETRY','INVALID_DEVICE','FAILED') THEN RAISE EXCEPTION 'invalid push result'; END IF;
 SELECT * INTO job FROM auth_private.push_outbox WHERE id=p_id AND finished_at IS NULL FOR UPDATE;
 IF job.id IS NULL THEN RETURN; END IF;
 IF p_result='INVALID_DEVICE' THEN
  UPDATE auth_private.push_devices SET revoked_at=now(),updated_at=now() WHERE id=job.device_id AND user_id=job.user_id AND session_id=job.session_id AND token_hash=job.token_hash;
 END IF;
 IF p_result='TICKET' THEN
  IF p_ticket IS NULL OR length(p_ticket) NOT BETWEEN 1 AND 256 THEN RAISE EXCEPTION 'invalid push ticket'; END IF;
  UPDATE auth_private.push_outbox SET ticket=p_ticket,available_at=now()+interval '15 minutes',attempts=0 WHERE id=p_id;
 ELSIF p_result='RETRY' THEN
  UPDATE auth_private.push_outbox SET available_at=now()+CASE WHEN ticket IS NOT NULL THEN interval '15 minutes' ELSE interval '30 seconds'*power(2,least(attempts,5)) END WHERE id=p_id;
 ELSE UPDATE auth_private.push_outbox SET finished_at=now() WHERE id=p_id;
 END IF;
END $$;
CREATE FUNCTION auth_api.assert_push_delivery_ready() RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT count(*)=3 FROM pg_trigger WHERE NOT tgisinternal AND tgenabled='O'
 AND tgname IN ('queue_goal_push','queue_activity_push','queue_invitation_push')
 AND tgfoid='auth_private.queue_generic_push()'::regprocedure;
$$;
REVOKE ALL ON FUNCTION auth_api.claim_push_notification(),auth_api.finish_push_notification(uuid,text,text),auth_api.assert_push_delivery_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.claim_push_notification(),auth_api.finish_push_notification(uuid,text,text),auth_api.assert_push_delivery_ready() TO acolira_app;