-- 0061: panorama de metas (contagens, indicador básico) exige CARE_GOALS, não ADVANCED_REPORTS.
-- Acompanhamento transversal: apenas contagens. Conteúdos clínicos e valores
-- criptografados permanecem exclusivos das funções por paciente.
CREATE OR REPLACE FUNCTION care_api.professional_goal_overview() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE output jsonb;
BEGIN
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN
    RAISE EXCEPTION 'denied' USING ERRCODE='42501';
  END IF;
  IF NOT billing_api.has_feature(app.current_user_id(),'CARE_GOALS') THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'patientId', x.patient_id,
    'activeGoals', x.active_goals,
    'proposedGoals', x.proposed_goals,
    'completedGoals', x.completed_goals,
    'observations7Days', x.observations_7_days
  ) ORDER BY x.patient_id),'[]'::jsonb)
  INTO output
  FROM (
    SELECT g.patient_id,
      COUNT(*) FILTER (WHERE g.status='ACTIVE')::integer AS active_goals,
      COUNT(*) FILTER (WHERE g.status='PROPOSED')::integer AS proposed_goals,
      COUNT(*) FILTER (WHERE g.status='COMPLETED')::integer AS completed_goals,
      COALESCE(SUM(CASE WHEN g.status IN ('ACTIVE','COMPLETED') THEN (
        SELECT COUNT(*) FROM app.care_goal_observations o
        WHERE o.goal_id=g.id AND o.created_at>=now()-interval '7 days'
          AND o.created_at>=g.accepted_at AND o.created_at>=r.history_access_from
      ) ELSE 0 END),0)::integer AS observations_7_days
    FROM app.care_goals g
    JOIN app.psychologist_patient_relationships r ON r.id=g.relationship_id
    WHERE g.psychologist_id=app.current_user_id()
      AND r.psychologist_id=app.current_user_id()
      AND r.patient_id=g.patient_id AND r.status='ACTIVE'
      AND g.created_at>=r.history_access_from
      AND app.can_access_patient(g.patient_id)
    GROUP BY g.patient_id
  ) x;

  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
  VALUES(app.current_user_id(),'CARE_GOALS_OVERVIEW_READ','psychologist',app.current_user_id());
  RETURN output;
END $$;
REVOKE ALL ON FUNCTION care_api.professional_goal_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.professional_goal_overview() TO acolira_app;
