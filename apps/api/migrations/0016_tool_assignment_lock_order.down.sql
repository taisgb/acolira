CREATE OR REPLACE FUNCTION care_api.lock_tool_assignment(p_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE a app.patient_tool_assignments%ROWTYPE;
BEGIN
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id;
 IF a.id IS NULL OR NOT (app.is_active_actor('PATIENT') AND a.patient_id=app.current_user_id()) THEN RAISE EXCEPTION 'Assignment denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users WHERE id=a.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=a.relationship_id FOR UPDATE;
 SELECT * INTO a FROM app.patient_tool_assignments WHERE id=p_id FOR UPDATE;
 IF NOT app.tool_assignment_usable(a.id,a.patient_id,a.tool_version_id) THEN RAISE EXCEPTION 'Assignment revoked' USING ERRCODE='42501'; END IF;
END $$;

