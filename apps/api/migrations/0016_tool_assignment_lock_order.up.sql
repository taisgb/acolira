-- Same lock order for assignment editing, session creation and autosave.
-- Existing versions, clinical content and RLS policies remain untouched.
CREATE OR REPLACE FUNCTION care_api.lock_tool_assignment(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a app.patient_tool_assignments%ROWTYPE; patient_actor boolean; professional_actor boolean;
BEGIN
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id;
 patient_actor:=app.is_active_actor('PATIENT') AND a.patient_id=app.current_user_id();
 professional_actor:=app.is_active_actor('PSYCHOLOGIST') AND a.psychologist_id=app.current_user_id();
 IF a.id IS NULL OR NOT(patient_actor OR professional_actor) THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users WHERE id=a.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=a.relationship_id FOR UPDATE;
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id FOR UPDATE;
 IF patient_actor THEN
  IF NOT app.tool_assignment_usable(a.id,a.patient_id,a.tool_version_id) THEN RAISE EXCEPTION 'Assignment revoked' USING ERRCODE='42501'; END IF;
 ELSE
  IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT app.tool_professional_access(a.psychologist_id)
   OR NOT EXISTS(SELECT 1 FROM app.psychologist_patient_relationships WHERE id=a.relationship_id AND status='ACTIVE' AND patient_id=a.patient_id AND psychologist_id=a.psychologist_id)
  THEN RAISE EXCEPTION 'Assignment revoked' USING ERRCODE='42501'; END IF;
  IF a.status<>'ACTIVE' THEN RAISE EXCEPTION 'Assignment closed' USING ERRCODE='23514'; END IF;
 END IF;
END $$;
REVOKE ALL ON FUNCTION care_api.lock_tool_assignment(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.lock_tool_assignment(uuid) TO acolira_app;
