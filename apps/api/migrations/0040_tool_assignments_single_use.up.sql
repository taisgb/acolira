-- Acolira: execução terapêutica é de uso único por indicação.
-- Sem exclusão de registros, sem alterações em conteúdo clínico.
BEGIN;
ALTER TABLE app.patient_tool_assignments ALTER COLUMN allow_reuse SET DEFAULT false;
CREATE OR REPLACE FUNCTION care_private.guard_tool_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 -- Uso único: não confiar na preferência enviada pelo cliente antigo.
 NEW.allow_reuse := false;
 PERFORM 1 FROM app.users WHERE id=NEW.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=NEW.relationship_id AND psychologist_id=NEW.psychologist_id AND patient_id=NEW.patient_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT app.tool_professional_access(NEW.psychologist_id) OR (TG_OP='INSERT' AND NOT EXISTS(
 SELECT 1 FROM app.tool_versions v JOIN app.tools t ON t.id=v.tool_id WHERE v.id=NEW.tool_version_id AND v.status='PUBLISHED' AND t.status='PUBLISHED' AND v.definition->>'category'='THERAPEUTIC')) THEN
 RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND OLD.status<>'ACTIVE' THEN RAISE EXCEPTION 'Assignment closed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION care_private.guard_tool_session() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
CREATE OR REPLACE FUNCTION care_private.finish_tool_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status='COMPLETED' AND OLD.status='IN_PROGRESS' AND NEW.assignment_id IS NOT NULL THEN
  UPDATE app.patient_tool_assignments SET status='COMPLETED',updated_at=now() WHERE id=NEW.assignment_id AND status='ACTIVE' ;
 END IF;
 RETURN NEW;
END $$;
COMMIT;
