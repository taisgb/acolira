-- Editing never changes consent, status or patient observations.
CREATE FUNCTION care_api.update_care_goal(p_id uuid,p_patient uuid,p_version integer,p_definition jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 SELECT * INTO g FROM app.care_goals WHERE id=p_id FOR UPDATE;
 IF g.id IS NULL OR g.patient_id<>p_patient OR g.psychologist_id<>app.current_user_id()
  OR g.status NOT IN ('PROPOSED','ACTIVE') OR NOT app.can_access_patient(g.patient_id)
  OR NOT billing_api.has_feature(app.current_user_id(),'ADVANCED_REPORTS') THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_version IS NULL OR g.version<>p_version THEN RAISE EXCEPTION 'version conflict' USING ERRCODE='40001'; END IF;
 UPDATE app.care_goals SET definition_encrypted=p_definition,version=version+1,updated_at=now() WHERE id=p_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_EDITED','care_goal',p_id);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION care_api.update_care_goal(uuid,uuid,integer,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.update_care_goal(uuid,uuid,integer,jsonb) TO acolira_app;
