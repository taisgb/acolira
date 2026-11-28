-- 0076 (DB-006): busca direta de uma meta por identificador, sem a janela de 100 registros de list_care_goals.
-- Mesma autorizacao de list_care_goals (0057): paciente dono; psicologa com vinculo ativo, recurso CARE_GOALS,
-- acesso ao paciente e historico permitido. Retorna jsonb array com 0 ou 1 elemento, no formato de list_care_goals.
CREATE OR REPLACE FUNCTION care_api.get_care_goal(p_patient uuid,p_goal uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF p_goal IS NULL THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 IF app.is_active_actor('PATIENT') THEN
  IF p_patient IS NOT NULL AND p_patient<>app.current_user_id() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 ELSIF NOT app.is_active_actor('PSYCHOLOGIST') OR p_patient IS NULL OR NOT app.can_access_patient(p_patient)
   OR NOT billing_api.has_feature(app.current_user_id(),'CARE_GOALS') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';
 END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO result FROM (
  SELECT g.*,CASE WHEN app.is_active_actor('PATIENT') OR g.status IN ('ACTIVE','COMPLETED') THEN COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at,o.id)
    FROM (SELECT x.id,x.value_encrypted,x.created_at FROM app.care_goal_observations x WHERE x.goal_id=g.id AND x.created_at>=g.accepted_at AND (app.is_active_actor('PATIENT') OR x.created_at>=r.history_access_from) ORDER BY x.created_at DESC,x.id DESC LIMIT 90) o),'[]'::jsonb) ELSE '[]'::jsonb END AS observations
  FROM app.care_goals g JOIN app.psychologist_patient_relationships r ON r.id=g.relationship_id
  WHERE g.id=p_goal AND ((app.is_active_actor('PATIENT') AND g.patient_id=app.current_user_id()) OR
     (r.status='ACTIVE' AND billing_api.has_feature(g.psychologist_id,'CARE_GOALS') AND g.psychologist_id=app.current_user_id() AND g.patient_id=p_patient AND g.created_at>=r.history_access_from AND app.can_access_patient(g.patient_id)))
  LIMIT 1
 ) q;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOALS_READ','patient',COALESCE(p_patient,app.current_user_id()));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION care_api.get_care_goal(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.get_care_goal(uuid,uuid) TO acolira_app;
