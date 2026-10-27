-- Impede rollback depois de conclusões automáticas: preserva integridade do histórico.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM app.audit_logs WHERE action='CARE_GOAL_ACTION_COMPLETED') THEN
   RAISE EXCEPTION 'Cannot rollback: action goals were completed by check-in';
 END IF;
END $$;
REVOKE ALL ON FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean) FROM acolira_app;
DROP FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb,boolean);

-- Compatibilidade exata com a função anterior da migration 0042.
CREATE FUNCTION care_api.checkin_care_goal(p_id uuid,p_goal uuid,p_date date,p_value jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 SELECT * INTO g FROM app.care_goals WHERE id=p_goal FOR UPDATE;
 IF g.id IS NULL OR g.status<>'ACTIVE' OR NOT app.is_active_actor('PATIENT')
    OR g.patient_id<>app.current_user_id() THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships
   WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'ADVANCED_REPORTS') THEN RETURN false; END IF;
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
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb) TO acolira_app;
