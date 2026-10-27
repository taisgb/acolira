-- 0041: patient-owned abandonment of historical IN_PROGRESS tool sessions.
-- No clinical data deletion, no unlock of COMPLETED / ABANDONED sessions.
-- Requires 0040_tool_assignments_single_use.up.sql.
BEGIN;
-- Extend the UPDATE row policy narrowly to the session owner. The trigger
-- below still rejects anything other than the single status transition
-- for rows whose normal write entitlement was revoked.
DROP POLICY tool_session_update ON app.tool_sessions;
CREATE POLICY tool_session_update ON app.tool_sessions
  FOR UPDATE TO acolira_app
  USING (app.tool_session_write(id) OR
         (app.is_active_actor('PATIENT') AND patient_id=app.current_user_id() AND status='IN_PROGRESS'))
  WITH CHECK (app.is_active_actor('PATIENT') AND patient_id=app.current_user_id());
CREATE OR REPLACE FUNCTION care_private.guard_tool_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v app.tool_versions%ROWTYPE; a app.patient_tool_assignments%ROWTYPE; candidate record;
BEGIN
 IF TG_OP='UPDATE' THEN
  -- Legacy sessions can be closed by their patient even if a professional
  -- assignment or plan has expired. This transition never edits answers.
  IF OLD.status='IN_PROGRESS' AND NEW.status='ABANDONED' THEN
   IF NOT app.is_active_actor('PATIENT') OR OLD.patient_id IS DISTINCT FROM app.current_user_id() THEN
    RAISE EXCEPTION 'Session close denied' USING ERRCODE='42501';
   END IF;
   IF NEW.revision<>OLD.revision+1 THEN
    RAISE EXCEPTION 'Session revision mismatch' USING ERRCODE='23514';
   END IF;
   -- Permit only the status/revision/audit timestamp fields to change.
   IF (to_jsonb(NEW)-'status'-'revision'-'updated_at') IS DISTINCT FROM
      (to_jsonb(OLD)-'status'-'revision'-'updated_at') THEN
    RAISE EXCEPTION 'Closing may not modify clinical content' USING ERRCODE='23514';
   END IF;
   RETURN NEW;
  END IF;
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
  IF EXISTS(SELECT 1 FROM app.tool_sessions WHERE assignment_id=a.id AND status IN ('IN_PROGRESS','COMPLETED')) THEN RAISE EXCEPTION 'Assignment already used' USING ERRCODE='23514'; END IF;
 END IF;
 IF NEW.source_emotional_record_id IS NOT NULL AND (v.definition->>'code'<>'TCC-001' OR NOT EXISTS(
 SELECT 1 FROM app.emotional_records WHERE id=NEW.source_emotional_record_id AND patient_id=NEW.patient_id AND deleted_at IS NULL)) THEN
 RAISE EXCEPTION 'Source record unavailable' USING ERRCODE='42501'; END IF;
 IF NEW.artifact_version_id IS NOT NULL AND (v.definition->>'code'<>'TE-003' OR NOT EXISTS(
 SELECT 1 FROM app.tool_artifact_versions av JOIN app.tool_artifacts ar ON ar.id=av.artifact_id WHERE av.id=NEW.artifact_version_id AND av.patient_id=NEW.patient_id AND ar.status='ACTIVE')) THEN
 RAISE EXCEPTION 'Artifact unavailable' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
COMMIT;
