ALTER TABLE app.plan_features DROP CONSTRAINT plan_features_feature_check;
ALTER TABLE app.plan_features ADD CONSTRAINT plan_features_feature_check CHECK(feature IN (
 'EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','ADVANCED_REPORTS',
 'SELF_GUIDED_TOOLS','THERAPEUTIC_LIBRARY','CUSTOM_THERAPEUTIC_TOOLS'));
INSERT INTO app.plan_features(plan_id,feature,enabled)
 SELECT p.id,f.feature,CASE WHEN f.feature='SELF_GUIDED_TOOLS' THEN p.code IN ('TRIAL','ESSENTIAL','PROFESSIONAL','ADVANCED')
 WHEN f.feature='THERAPEUTIC_LIBRARY' THEN p.code IN ('PROFESSIONAL','ADVANCED') ELSE false END
 FROM app.plans p CROSS JOIN (VALUES('SELF_GUIDED_TOOLS'),('THERAPEUTIC_LIBRARY'),('CUSTOM_THERAPEUTIC_TOOLS')) f(feature)
 ON CONFLICT(plan_id,feature) DO NOTHING;

CREATE FUNCTION app.tool_professional_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT billing_api.has_feature(p_id,'THERAPEUTIC_LIBRARY') AND EXISTS(SELECT 1 FROM app.tool_beta_access WHERE psychologist_id=p_id AND enabled)
$$;
CREATE FUNCTION app.tool_patient_feature(p_patient uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app.is_active_actor('PATIENT') AND p_patient=app.current_user_id() AND EXISTS(
  SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.patient_id=p_patient AND r.status='ACTIVE'
   AND billing_api.has_feature(r.psychologist_id,p_feature)
   AND (p_feature='SELF_GUIDED_TOOLS' OR (p_feature='THERAPEUTIC_LIBRARY' AND app.tool_professional_access(r.psychologist_id))))
$$;
CREATE FUNCTION app.tool_session_read(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.tool_sessions s JOIN app.tool_versions v ON v.id=s.tool_version_id
 WHERE s.id=p_id AND ((app.is_active_actor('PATIENT') AND s.patient_id=app.current_user_id())
 OR (v.definition->>'category'='THERAPEUTIC' AND app.tool_professional_access(app.current_user_id()) AND app.can_read_record(s.patient_id,s.started_at))))
$$;
CREATE FUNCTION app.tool_assignment_usable(p_id uuid,p_patient uuid,p_version uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.patient_tool_assignments a JOIN app.psychologist_patient_relationships r ON r.id=a.relationship_id
  WHERE a.id=p_id AND a.patient_id=p_patient AND a.tool_version_id=p_version AND a.status='ACTIVE'
  AND a.available_from<=now() AND (a.available_until IS NULL OR a.available_until>now())
  AND r.status='ACTIVE' AND r.patient_id=p_patient AND r.psychologist_id=a.psychologist_id
  AND app.tool_professional_access(a.psychologist_id))
$$;
CREATE FUNCTION app.tool_session_write(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.tool_sessions s JOIN app.tool_versions v ON v.id=s.tool_version_id
 WHERE s.id=p_id AND s.patient_id=app.current_user_id() AND app.is_active_actor('PATIENT') AND s.status='IN_PROGRESS'
 AND ((v.definition->>'category'='SELF_GUIDED' AND s.assignment_id IS NULL AND app.tool_patient_feature(s.patient_id,'SELF_GUIDED_TOOLS'))
  OR (v.definition->>'category'='THERAPEUTIC' AND app.tool_assignment_usable(s.assignment_id,s.patient_id,s.tool_version_id))))
$$;
CREATE FUNCTION app.tool_version_read(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE v.id=p_id AND
  ((t.status='PUBLISHED' AND v.status='PUBLISHED' AND
   ((v.definition->>'category'='SELF_GUIDED' AND app.tool_patient_feature(app.current_user_id(),'SELF_GUIDED_TOOLS'))
    OR (v.definition->>'category'='THERAPEUTIC' AND app.is_active_actor('PSYCHOLOGIST') AND app.tool_professional_access(app.current_user_id()))
    OR (app.is_active_actor('PATIENT') AND EXISTS(SELECT 1 FROM app.patient_tool_assignments a WHERE a.patient_id=app.current_user_id() AND a.tool_version_id=v.id AND app.tool_assignment_usable(a.id,a.patient_id,v.id)))))
   OR EXISTS(SELECT 1 FROM app.tool_sessions s WHERE s.tool_version_id=v.id AND app.tool_session_read(s.id))))
$$;
REVOKE ALL ON FUNCTION app.tool_professional_access(uuid),app.tool_patient_feature(uuid,text),app.tool_session_read(uuid),app.tool_assignment_usable(uuid,uuid,uuid),app.tool_session_write(uuid),app.tool_version_read(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.tool_professional_access(uuid),app.tool_patient_feature(uuid,text),app.tool_session_read(uuid),app.tool_assignment_usable(uuid,uuid,uuid),app.tool_session_write(uuid),app.tool_version_read(uuid) TO acolira_app;

CREATE POLICY tool_catalog_read ON app.tools FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tool_versions v WHERE v.tool_id=tools.id AND app.tool_version_read(v.id)));
CREATE POLICY tool_version_read ON app.tool_versions FOR SELECT TO acolira_app USING(app.tool_version_read(id));
CREATE POLICY tool_step_read ON app.tool_steps FOR SELECT TO acolira_app USING(app.tool_version_read(tool_version_id));
CREATE POLICY tool_approach_link_read ON app.tool_approaches FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tools t WHERE t.id=tool_id));
CREATE POLICY tool_goal_link_read ON app.tool_goals FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tools t WHERE t.id=tool_id));
CREATE POLICY tool_topic_link_read ON app.tool_topics FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tools t WHERE t.id=tool_id));
CREATE POLICY tool_approach_read ON app.therapeutic_approaches FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tool_approaches a WHERE a.approach_id=id));
CREATE POLICY tool_goal_read ON app.therapeutic_goals FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tool_goals a WHERE a.goal_id=id));
CREATE POLICY tool_topic_read ON app.therapeutic_topics FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tool_topics a WHERE a.topic_id=id));
CREATE POLICY tool_assignment_read ON app.patient_tool_assignments FOR SELECT TO acolira_app USING(
 (app.is_active_actor('PATIENT') AND patient_id=app.current_user_id() AND app.tool_patient_feature(patient_id,'THERAPEUTIC_LIBRARY'))
 OR (psychologist_id=app.current_user_id() AND app.tool_professional_access(psychologist_id) AND app.can_access_patient(patient_id)));
CREATE POLICY tool_assignment_insert ON app.patient_tool_assignments FOR INSERT TO acolira_app WITH CHECK(
 psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') AND app.tool_professional_access(psychologist_id) AND app.can_access_patient(patient_id));
CREATE POLICY tool_assignment_update ON app.patient_tool_assignments FOR UPDATE TO acolira_app USING(
 psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') AND app.tool_professional_access(psychologist_id) AND app.can_access_patient(patient_id));
CREATE POLICY tool_session_read ON app.tool_sessions FOR SELECT TO acolira_app USING((app.is_active_actor('PATIENT') AND patient_id=app.current_user_id()) OR app.tool_session_read(id));
CREATE POLICY tool_session_insert ON app.tool_sessions FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY tool_session_update ON app.tool_sessions FOR UPDATE TO acolira_app USING(app.tool_session_write(id)) WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY tool_answer_read ON app.tool_answers FOR SELECT TO acolira_app USING(app.tool_session_read(session_id));
CREATE POLICY tool_answer_insert ON app.tool_answers FOR INSERT TO acolira_app WITH CHECK(app.tool_session_write(session_id));
CREATE POLICY tool_answer_update ON app.tool_answers FOR UPDATE TO acolira_app USING(app.tool_session_write(session_id)) WITH CHECK(app.tool_session_write(session_id));
CREATE POLICY tool_mutation_read ON app.tool_session_mutations FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.tool_sessions s WHERE s.id=session_id AND s.patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')));
CREATE POLICY tool_mutation_insert ON app.tool_session_mutations FOR INSERT TO acolira_app WITH CHECK(EXISTS(SELECT 1 FROM app.tool_sessions s WHERE s.id=session_id AND s.patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')));
CREATE POLICY tool_feedback_read ON app.tool_feedback FOR SELECT TO acolira_app USING(actor_user_id=app.current_user_id() AND app.tool_session_read(session_id));
CREATE POLICY tool_feedback_insert ON app.tool_feedback FOR INSERT TO acolira_app WITH CHECK(actor_user_id=app.current_user_id() AND role=app.current_app_role() AND app.tool_session_read(session_id));
CREATE POLICY tool_feedback_update ON app.tool_feedback FOR UPDATE TO acolira_app USING(actor_user_id=app.current_user_id() AND app.tool_session_read(session_id));
CREATE POLICY tool_artifact_read ON app.tool_artifacts FOR SELECT TO acolira_app USING((app.is_active_actor('PATIENT') AND patient_id=app.current_user_id()) OR (app.tool_professional_access(app.current_user_id()) AND app.can_read_record(patient_id,created_at)));
CREATE POLICY tool_artifact_insert ON app.tool_artifacts FOR INSERT TO acolira_app WITH CHECK(app.is_active_actor('PATIENT') AND patient_id=app.current_user_id() AND app.tool_patient_feature(patient_id,'THERAPEUTIC_LIBRARY'));
CREATE POLICY tool_artifact_update ON app.tool_artifacts FOR UPDATE TO acolira_app USING(app.is_active_actor('PATIENT') AND patient_id=app.current_user_id());
CREATE POLICY tool_artifact_version_read ON app.tool_artifact_versions FOR SELECT TO acolira_app USING(app.tool_session_read(session_id));
CREATE POLICY tool_artifact_version_insert ON app.tool_artifact_versions FOR INSERT TO acolira_app WITH CHECK(app.is_active_actor('PATIENT') AND patient_id=app.current_user_id() AND app.tool_session_read(session_id));
GRANT SELECT ON app.tools,app.tool_versions,app.tool_steps,app.therapeutic_approaches,app.therapeutic_goals,app.therapeutic_topics,app.tool_approaches,app.tool_goals,app.tool_topics,app.patient_tool_assignments,app.tool_sessions,app.tool_answers,app.tool_session_mutations,app.tool_feedback,app.tool_artifacts,app.tool_artifact_versions TO acolira_app;
GRANT INSERT(id,patient_id,psychologist_id,relationship_id,tool_version_id,custom_instruction_encrypted,config_encrypted,available_from,available_until,allow_reuse,idempotency_key,request_encrypted) ON app.patient_tool_assignments TO acolira_app;
GRANT UPDATE(custom_instruction_encrypted,config_encrypted,available_from,available_until,allow_reuse,status,updated_at) ON app.patient_tool_assignments TO acolira_app;
GRANT INSERT(id,patient_id,assignment_id,tool_version_id,source_emotional_record_id,artifact_version_id,config_snapshot_encrypted,phase,idempotency_key,request_encrypted) ON app.tool_sessions TO acolira_app;
GRANT UPDATE(status,phase,revision,last_saved_at,completed_at,updated_at) ON app.tool_sessions TO acolira_app;
GRANT INSERT(id,session_id,tool_version_id,step_id,value_encrypted) ON app.tool_answers TO acolira_app;
GRANT UPDATE(value_encrypted,updated_at) ON app.tool_answers TO acolira_app;
GRANT INSERT(session_id,idempotency_key,request_encrypted,result_revision) ON app.tool_session_mutations TO acolira_app;
GRANT INSERT(id,session_id,actor_user_id,role,rating,comment_encrypted) ON app.tool_feedback TO acolira_app;
GRANT UPDATE(rating,comment_encrypted,updated_at) ON app.tool_feedback TO acolira_app;
GRANT INSERT(id,patient_id,tool_id) ON app.tool_artifacts TO acolira_app;
GRANT UPDATE(status,updated_at) ON app.tool_artifacts TO acolira_app;
GRANT INSERT(id,artifact_id,patient_id,session_id,version) ON app.tool_artifact_versions TO acolira_app;

CREATE FUNCTION care_private.guard_tool_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' AND NEW.status NOT IN ('DRAFT','IN_REVIEW') THEN RAISE EXCEPTION 'Publish only after inserting steps' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' AND OLD.status IN ('PUBLISHED','ARCHIVED') THEN RAISE EXCEPTION 'Published version is immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND OLD.status IN ('PUBLISHED','ARCHIVED') AND
  ((to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') OR NEW.status<>'ARCHIVED') THEN
  RAISE EXCEPTION 'Published version is immutable' USING ERRCODE='23514';
 END IF;
 IF TG_OP='UPDATE' AND NEW.status='PUBLISHED' AND OLD.status IN ('DRAFT','IN_REVIEW') THEN
  IF NOT EXISTS(SELECT 1 FROM app.tool_steps WHERE tool_version_id=NEW.id) THEN RAISE EXCEPTION 'Version has no steps' USING ERRCODE='23514'; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
CREATE FUNCTION care_private.guard_tool_step() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE vid uuid; BEGIN
 vid:=CASE WHEN TG_OP='DELETE' THEN OLD.tool_version_id ELSE NEW.tool_version_id END;
 PERFORM 1 FROM app.tool_versions WHERE id=vid AND status IN ('DRAFT','IN_REVIEW') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Published steps are immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND NEW.tool_version_id<>OLD.tool_version_id THEN RAISE EXCEPTION 'Step cannot change version' USING ERRCODE='23514'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
CREATE TRIGGER tool_version_guard BEFORE INSERT OR UPDATE OR DELETE ON app.tool_versions FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_version();
CREATE TRIGGER tool_step_guard BEFORE INSERT OR UPDATE OR DELETE ON app.tool_steps FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_step();

CREATE FUNCTION care_private.guard_tool_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM app.users WHERE id=NEW.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=NEW.relationship_id AND psychologist_id=NEW.psychologist_id AND patient_id=NEW.patient_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT app.tool_professional_access(NEW.psychologist_id) OR (TG_OP='INSERT' AND NOT EXISTS(
 SELECT 1 FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE v.id=NEW.tool_version_id AND v.status='PUBLISHED' AND t.status='PUBLISHED' AND v.definition->>'category'='THERAPEUTIC')) THEN
 RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'ACTIVE' THEN RAISE EXCEPTION 'Assignment closed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tool_assignment_guard BEFORE INSERT OR UPDATE ON app.patient_tool_assignments FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_assignment();

CREATE FUNCTION care_private.guard_tool_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v app.tool_versions%ROWTYPE; a app.patient_tool_assignments%ROWTYPE; candidate record;
BEGIN
 IF TG_OP='UPDATE' THEN
  PERFORM care_api.lock_tool_session(OLD.id);
  IF OLD.status<>'IN_PROGRESS' THEN RAISE EXCEPTION 'Completed session is immutable' USING ERRCODE='23514'; END IF;
  IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Session revision mismatch' USING ERRCODE='23514'; END IF;
  IF NOT app.tool_session_write(OLD.id) THEN RAISE EXCEPTION 'Session access revoked' USING ERRCODE='42501'; END IF;
  RETURN NEW;
 END IF;
 SELECT * INTO v FROM app.tool_versions WHERE id=NEW.tool_version_id AND status='PUBLISHED';
 IF v.id IS NULL OR NOT EXISTS(SELECT 1 FROM app.tools WHERE id=v.tool_id AND status='PUBLISHED') THEN RAISE EXCEPTION 'Version unavailable' USING ERRCODE='42501'; END IF;
 IF v.definition->>'category'='SELF_GUIDED' THEN
  IF NEW.assignment_id IS NOT NULL OR NEW.source_emotional_record_id IS NOT NULL OR NEW.artifact_version_id IS NOT NULL THEN RAISE EXCEPTION 'Invalid self guided session' USING ERRCODE='23514'; END IF;
  FOR candidate IN SELECT r.id,r.psychologist_id FROM app.psychologist_patient_relationships r WHERE r.patient_id=NEW.patient_id AND r.status='ACTIVE' ORDER BY r.psychologist_id,r.id LOOP
   PERFORM 1 FROM app.users WHERE id=candidate.psychologist_id FOR UPDATE;
   PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=candidate.id AND status='ACTIVE' FOR UPDATE;
   IF FOUND AND billing_api.has_feature(candidate.psychologist_id,'SELF_GUIDED_TOOLS') THEN RETURN NEW; END IF;
  END LOOP;
  RAISE EXCEPTION 'Self guided access denied' USING ERRCODE='42501';
 ELSE
  SELECT * INTO a FROM app.patient_tool_assignments WHERE id=NEW.assignment_id;
  PERFORM 1 FROM app.users WHERE id=a.psychologist_id FOR UPDATE;
  PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=a.relationship_id FOR UPDATE;
  SELECT * INTO a FROM app.patient_tool_assignments WHERE id=NEW.assignment_id FOR UPDATE;
  IF NOT app.tool_assignment_usable(a.id,NEW.patient_id,NEW.tool_version_id) THEN RAISE EXCEPTION 'Assignment unavailable' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM app.tool_sessions WHERE assignment_id=a.id AND (status='IN_PROGRESS' OR (NOT a.allow_reuse AND status='COMPLETED'))) THEN RAISE EXCEPTION 'Assignment already used' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.source_emotional_record_id IS NOT NULL AND (v.definition->>'code'<>'TCC-001' OR NOT EXISTS(
 SELECT 1 FROM app.emotional_records WHERE id=NEW.source_emotional_record_id AND patient_id=NEW.patient_id AND deleted_at IS NULL)) THEN
 RAISE EXCEPTION 'Source record unavailable' USING ERRCODE='42501'; END IF;
 IF NEW.artifact_version_id IS NOT NULL AND (v.definition->>'code'<>'TE-003' OR NOT EXISTS(
 SELECT 1 FROM app.tool_artifact_versions av JOIN app.tool_artifacts ar ON ar.id=av.artifact_id WHERE av.id=NEW.artifact_version_id AND av.patient_id=NEW.patient_id AND ar.status='ACTIVE')) THEN
 RAISE EXCEPTION 'Artifact unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tool_session_guard BEFORE INSERT OR UPDATE ON app.tool_sessions FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_session();
CREATE FUNCTION care_private.guard_tool_answer() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM care_api.lock_tool_session(NEW.session_id);
 IF NOT app.tool_session_write(NEW.session_id) OR EXISTS(SELECT 1 FROM app.tool_steps WHERE id=NEW.step_id AND config->'answer'='null'::jsonb) THEN RAISE EXCEPTION 'Answer denied' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tool_answer_guard BEFORE INSERT OR UPDATE ON app.tool_answers FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_answer();
REVOKE ALL ON FUNCTION care_private.guard_tool_version(),care_private.guard_tool_step(),care_private.guard_tool_assignment(),care_private.guard_tool_session(),care_private.guard_tool_answer() FROM PUBLIC;

CREATE FUNCTION care_api.tool_event(p_action text,p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v app.tool_versions%ROWTYPE; category text;
BEGIN
 IF p_action IN ('therapeutic_tool_assigned','assignment_cancelled') THEN
  SELECT tv.* INTO v FROM app.patient_tool_assignments a JOIN app.tool_versions tv ON tv.id=a.tool_version_id
   WHERE a.id=p_id AND a.psychologist_id=app.current_user_id() AND app.can_access_patient(a.patient_id) AND app.tool_professional_access(a.psychologist_id);
 ELSE
  IF p_action NOT IN ('self_guided_tool_started','self_guided_tool_completed','therapeutic_tool_started','therapeutic_tool_resumed','therapeutic_tool_completed','therapeutic_tool_reused') THEN RAISE EXCEPTION 'Invalid tool event' USING ERRCODE='42501'; END IF;
  SELECT tv.* INTO v FROM app.tool_sessions s JOIN app.tool_versions tv ON tv.id=s.tool_version_id
   WHERE s.id=p_id AND s.patient_id=app.current_user_id() AND app.is_active_actor('PATIENT');
  category:=v.definition->>'category';
  IF (p_action LIKE 'self_guided_%') IS DISTINCT FROM (category='SELF_GUIDED') THEN RAISE EXCEPTION 'Invalid tool event category' USING ERRCODE='42501'; END IF;
 END IF;
 IF v.id IS NULL THEN RAISE EXCEPTION 'Tool event denied' USING ERRCODE='42501'; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe)
 VALUES(app.current_user_id(),p_action,'tool',p_id,jsonb_build_object('tool_code',v.definition->>'code','tool_version',v.version,'timestamp',now()));
END $$;
REVOKE ALL ON FUNCTION care_api.tool_event(text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.tool_event(text,uuid) TO acolira_app;

-- Only reviewed, non-clinical catalog metadata may be stored by the tool event writer.
ALTER TABLE app.audit_logs DROP CONSTRAINT audit_logs_metadata_safe_check;
ALTER TABLE app.audit_logs ADD CONSTRAINT audit_logs_metadata_safe_check CHECK (
 metadata_safe='{}'::jsonb OR (
 resource_type='tool' AND action IN ('therapeutic_tool_assigned','assignment_cancelled','self_guided_tool_started','self_guided_tool_completed','therapeutic_tool_started','therapeutic_tool_resumed','therapeutic_tool_completed','therapeutic_tool_reused')
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['tool_code','tool_version','timestamp']
 AND (metadata_safe-ARRAY['tool_code','tool_version','timestamp'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'tool_code')='string'
 AND (metadata_safe->>'tool_code') ~ '^(SG|TCC|ACT|DBT|GES|TE)-[0-9]{3}$'
 AND jsonb_typeof(metadata_safe->'tool_version')='string'
 AND (metadata_safe->>'tool_version') ~ '^[0-9]+\.[0-9]+$'
 AND jsonb_typeof(metadata_safe->'timestamp')='string'
 AND length(metadata_safe->>'timestamp')<=40
 ));


-- Lock the same professional and relationship rows used by billing/revocation before taking snapshots.
CREATE FUNCTION care_api.lock_tool_assignment(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a app.patient_tool_assignments%ROWTYPE;
BEGIN
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id;
 IF a.id IS NULL OR NOT (app.is_active_actor('PATIENT') AND a.patient_id=app.current_user_id()) THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users WHERE id=a.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=a.relationship_id FOR UPDATE;
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id FOR UPDATE;
 IF NOT app.tool_assignment_usable(a.id,a.patient_id,a.tool_version_id) THEN RAISE EXCEPTION 'Assignment revoked' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION care_api.lock_tool_session(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s app.tool_sessions%ROWTYPE; r record;
BEGIN
 SELECT * INTO s FROM app.tool_sessions WHERE id=p_id;
 IF s.id IS NULL OR NOT(app.is_active_actor('PATIENT') AND s.patient_id=app.current_user_id()) THEN RAISE EXCEPTION 'Session denied' USING ERRCODE='42501'; END IF;
 IF s.assignment_id IS NOT NULL THEN PERFORM care_api.lock_tool_assignment(s.assignment_id);
 ELSE
  FOR r IN SELECT id,psychologist_id FROM app.psychologist_patient_relationships WHERE patient_id=s.patient_id AND status='ACTIVE' ORDER BY psychologist_id,id LOOP
   PERFORM 1 FROM app.users WHERE id=r.psychologist_id FOR UPDATE;
   PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=r.id FOR UPDATE;
  END LOOP;
 END IF;
 PERFORM 1 FROM app.tool_sessions WHERE id=p_id FOR UPDATE;
 IF NOT app.tool_session_write(p_id) THEN RAISE EXCEPTION 'Session revoked' USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION care_api.lock_tool_assignment(uuid),care_api.lock_tool_session(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.lock_tool_assignment(uuid),care_api.lock_tool_session(uuid) TO acolira_app;

CREATE FUNCTION care_private.guard_tool_artifact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.patient_id::text||':artifacts',0));
 IF TG_OP='INSERT' THEN
  IF NOT EXISTS(SELECT 1 FROM app.tools WHERE id=NEW.tool_id AND code='TE-003') OR (SELECT count(*) FROM app.tool_artifacts WHERE patient_id=NEW.patient_id AND status='ACTIVE')>=8 THEN RAISE EXCEPTION 'Artifact limit or tool mismatch' USING ERRCODE='23514'; END IF;
 ELSIF NEW.status<>'ARCHIVED' THEN RAISE EXCEPTION 'Archived artifact cannot be reactivated' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION care_private.guard_tool_artifact_version() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s app.tool_sessions%ROWTYPE; ar app.tool_artifacts%ROWTYPE;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Artifact versions are immutable' USING ERRCODE='23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.patient_id::text||':artifacts',0));
 SELECT * INTO ar FROM app.tool_artifacts WHERE id=NEW.artifact_id FOR UPDATE;
 SELECT * INTO s FROM app.tool_sessions WHERE id=NEW.session_id;
 IF ar.id IS NULL OR ar.status<>'ACTIVE' OR s.id IS NULL OR s.status<>'COMPLETED' OR s.phase<>'CREATE' OR ar.patient_id<>NEW.patient_id OR s.patient_id<>NEW.patient_id
 OR NOT EXISTS(SELECT 1 FROM app.tool_versions WHERE id=s.tool_version_id AND tool_id=ar.tool_id AND definition->>'code'='TE-003')
 OR NEW.version<>(SELECT coalesce(max(version),0)+1 FROM app.tool_artifact_versions WHERE artifact_id=ar.id)
 THEN RAISE EXCEPTION 'Artifact version denied' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tool_artifact_guard BEFORE INSERT OR UPDATE ON app.tool_artifacts FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_artifact();
CREATE TRIGGER tool_artifact_version_guard BEFORE INSERT OR UPDATE OR DELETE ON app.tool_artifact_versions FOR EACH ROW EXECUTE FUNCTION care_private.guard_tool_artifact_version();
REVOKE ALL ON FUNCTION care_private.guard_tool_artifact(),care_private.guard_tool_artifact_version() FROM PUBLIC;


CREATE FUNCTION care_private.finish_tool_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status='COMPLETED' AND OLD.status='IN_PROGRESS' AND NEW.assignment_id IS NOT NULL THEN
  UPDATE app.patient_tool_assignments SET status='COMPLETED',updated_at=now() WHERE id=NEW.assignment_id AND status='ACTIVE' AND NOT allow_reuse;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER tool_assignment_completion AFTER UPDATE ON app.tool_sessions FOR EACH ROW EXECUTE FUNCTION care_private.finish_tool_assignment();
REVOKE ALL ON FUNCTION care_private.finish_tool_assignment() FROM PUBLIC;

