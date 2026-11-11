-- 0057: Independently authorize basic care goals without enabling ADVANCED_REPORTS.
-- PostgreSQL 17; runs as acolira_migrator inside the normal versioned migrator.
-- Existing clinical data stays encrypted; no new runtime table privileges or RLS changes.

ALTER TABLE app.plan_features DROP CONSTRAINT plan_features_feature_check;
ALTER TABLE app.plan_features ADD CONSTRAINT plan_features_feature_check CHECK(feature IN (
 'EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS',
 'ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','PROFESSIONAL_SPACE',
 'CUSTOM_SPACE_COLOR','ADVANCED_REPORTS','SELF_GUIDED_TOOLS','THERAPEUTIC_LIBRARY',
 'CUSTOM_THERAPEUTIC_TOOLS','CARE_GOALS'));

-- The independent CARE_GOALS grant does not imply analytics, premium reports or custom space.
INSERT INTO app.plan_features(plan_id,feature,enabled)
SELECT p.id,'CARE_GOALS',p.code IN ('TRIAL','ESSENTIAL','PROFESSIONAL','ADVANCED','BETA','GUEST')
FROM app.plans p
ON CONFLICT(plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;

-- Only the existing goal-specific database routines switch to CARE_GOALS.
-- All their relationship/actor checks, audit statements, row locks and crypto stay intact.

CREATE OR REPLACE FUNCTION care_api.list_care_goals(p_patient uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF app.is_active_actor('PATIENT') THEN
  IF p_patient IS NOT NULL AND p_patient<>app.current_user_id() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 ELSIF NOT app.is_active_actor('PSYCHOLOGIST') OR p_patient IS NULL OR NOT app.can_access_patient(p_patient)
   OR NOT billing_api.has_feature(app.current_user_id(),'CARE_GOALS') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';
 END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO result FROM (
  SELECT g.*,CASE WHEN app.is_active_actor('PATIENT') OR g.status IN ('ACTIVE','COMPLETED') THEN COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at,o.id)
    FROM (SELECT x.id,x.value_encrypted,x.created_at FROM app.care_goal_observations x WHERE x.goal_id=g.id AND x.created_at>=g.accepted_at AND (app.is_active_actor('PATIENT') OR x.created_at>=r.history_access_from) ORDER BY x.created_at DESC,x.id DESC LIMIT 90) o),'[]'::jsonb) ELSE '[]'::jsonb END AS observations
  FROM app.care_goals g JOIN app.psychologist_patient_relationships r ON r.id=g.relationship_id
  WHERE ((app.is_active_actor('PATIENT') AND g.patient_id=app.current_user_id()) OR
     (r.status='ACTIVE' AND billing_api.has_feature(g.psychologist_id,'CARE_GOALS') AND g.psychologist_id=app.current_user_id() AND g.patient_id=p_patient AND g.created_at>=r.history_access_from AND app.can_access_patient(g.patient_id)))
  ORDER BY g.created_at DESC,g.id LIMIT 100
 ) q;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOALS_READ','patient',COALESCE(p_patient,app.current_user_id()));
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION care_api.create_care_goal(p_id uuid,p_patient uuid,p_definition jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rel uuid;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT app.can_access_patient(p_patient) OR NOT billing_api.has_feature(app.current_user_id(),'CARE_GOALS') THEN RETURN false; END IF;
 SELECT id INTO rel FROM app.psychologist_patient_relationships WHERE patient_id=p_patient AND psychologist_id=app.current_user_id() AND status='ACTIVE' FOR UPDATE;
 IF rel IS NULL THEN RETURN false; END IF;
 IF (SELECT count(*) FROM app.care_goals WHERE relationship_id=rel AND status IN ('PROPOSED','ACTIVE'))>=50 THEN RAISE EXCEPTION 'limit' USING ERRCODE='22023'; END IF;
 INSERT INTO app.care_goals(id,patient_id,psychologist_id,relationship_id,definition_encrypted) VALUES(p_id,p_patient,app.current_user_id(),rel,p_definition);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_PROPOSED','care_goal',p_id);
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION care_api.set_care_goal_status(p_id uuid,p_version integer,p_status text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 SELECT * INTO g FROM app.care_goals WHERE id=p_id FOR UPDATE;
 IF g.id IS NULL THEN RETURN false; END IF;
 IF app.is_active_actor('PATIENT') AND g.patient_id=app.current_user_id() THEN
  IF NOT ((g.status='PROPOSED' AND p_status IN ('ACTIVE','DECLINED')) OR (g.status IN ('ACTIVE','COMPLETED') AND p_status='WITHDRAWN')) THEN RETURN false; END IF;
 ELSIF app.is_active_actor('PSYCHOLOGIST') AND g.psychologist_id=app.current_user_id() AND app.can_access_patient(g.patient_id) THEN
  IF g.status<>'ACTIVE' OR p_status<>'COMPLETED' THEN RETURN false; END IF;
 ELSE RETURN false;
 END IF;
 IF p_status IN ('ACTIVE','COMPLETED') THEN
  PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
  IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'CARE_GOALS') THEN RETURN false; END IF;
 END IF;
 IF p_version IS NULL OR g.version<>p_version THEN RAISE EXCEPTION 'version conflict' USING ERRCODE='40001'; END IF;
 UPDATE app.care_goals SET status=p_status,version=version+1,updated_at=now(),accepted_at=CASE WHEN p_status='ACTIVE' THEN now() ELSE accepted_at END WHERE id=p_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_STATUS_CHANGED','care_goal',p_id);
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION care_api.observe_care_goal(p_id uuid,p_goal uuid,p_value jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 SELECT * INTO g FROM app.care_goals WHERE id=p_goal FOR UPDATE;
 IF g.id IS NULL OR g.status<>'ACTIVE' OR NOT app.is_active_actor('PATIENT') OR g.patient_id<>app.current_user_id() THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'CARE_GOALS') THEN RETURN false; END IF;
 IF (SELECT count(*) FROM app.care_goal_observations WHERE goal_id=p_goal AND created_at>=now()-interval '1 day')>=24 THEN RAISE EXCEPTION 'limit' USING ERRCODE='22023'; END IF;
 INSERT INTO app.care_goal_observations(id,goal_id,value_encrypted) VALUES(p_id,p_goal,p_value);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_OBSERVED','care_goal',p_goal);
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION care_api.update_care_goal(p_id uuid,p_patient uuid,p_version integer,p_definition jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 SELECT * INTO g FROM app.care_goals WHERE id=p_id FOR UPDATE;
 IF g.id IS NULL OR g.patient_id<>p_patient OR g.psychologist_id<>app.current_user_id()
  OR g.status NOT IN ('PROPOSED','ACTIVE') OR NOT app.can_access_patient(g.patient_id)
  OR NOT billing_api.has_feature(app.current_user_id(),'CARE_GOALS') THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_version IS NULL OR g.version<>p_version THEN RAISE EXCEPTION 'version conflict' USING ERRCODE='40001'; END IF;
 UPDATE app.care_goals SET definition_encrypted=p_definition,version=version+1,updated_at=now() WHERE id=p_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_EDITED','care_goal',p_id);
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION care_api.checkin_care_goal(
 p_id uuid,p_goal uuid,p_date date,p_value jsonb,p_complete_action boolean
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 IF p_complete_action IS NULL THEN
   RAISE EXCEPTION 'invalid action completion' USING ERRCODE='22023';
 END IF;
 SELECT * INTO g FROM app.care_goals WHERE id=p_goal FOR UPDATE;
 IF g.id IS NULL OR g.status<>'ACTIVE' OR NOT app.is_active_actor('PATIENT')
    OR g.patient_id<>app.current_user_id() THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships
   WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'CARE_GOALS') THEN RETURN false; END IF;
 IF p_date IS NULL OR p_date<(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date-8
   OR p_date>(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date+1 THEN
   RAISE EXCEPTION 'invalid date' USING ERRCODE='22023';
 END IF;
 IF (SELECT count(*) FROM app.care_goal_observations
   WHERE goal_id=p_goal AND created_at>=now()-interval '1 day')>=24 THEN
   RAISE EXCEPTION 'limit' USING ERRCODE='22023';
 END IF;
 INSERT INTO app.care_goal_observations(id,goal_id,value_encrypted,checkin_date)
   VALUES(p_id,p_goal,p_value,p_date);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
   VALUES(app.current_user_id(),'CARE_GOAL_DAILY_CHECKIN','care_goal',p_goal);
 IF p_complete_action THEN
   UPDATE app.care_goals SET status='COMPLETED',version=version+1,updated_at=now()
     WHERE id=p_goal AND status='ACTIVE';
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
     VALUES(app.current_user_id(),'CARE_GOAL_ACTION_COMPLETED','care_goal',p_goal);
 END IF;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION auth_private.professional_notice_visible(p_id uuid) RETURNS boolean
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
  RETURN billing_api.has_feature(n.user_id,'CARE_GOALS') AND EXISTS(
   SELECT 1 FROM app.care_goal_observations o JOIN app.care_goals g ON g.id=o.goal_id
   WHERE o.id=n.resource_id AND o.checkin_date IS NOT NULL AND g.relationship_id=n.relationship_id
   AND g.patient_id=patient AND g.psychologist_id=n.user_id AND g.status='ACTIVE');
 END IF;
END $$;

CREATE OR REPLACE FUNCTION auth_api.claim_push_notification()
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
    WHERE g.id=job.resource_id AND g.patient_id=job.user_id AND g.status='PROPOSED' AND billing_api.has_feature(g.psychologist_id,'CARE_GOALS') AND r.status='ACTIVE' AND r.patient_id=g.patient_id AND r.psychologist_id=g.psychologist_id AND p.status='ACTIVE') INTO valid;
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
