DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM app.care_goals) OR EXISTS(SELECT 1 FROM app.emotional_records WHERE cardinality(context_tags)>0 OR context_analysis_allowed) THEN
  RAISE EXCEPTION 'Cannot discard patient goals or context categories; retain/export data before rollback';
 END IF;
END $$;
UPDATE app.plan_features SET enabled=false WHERE feature='ADVANCED_REPORTS' AND plan_id IN (SELECT id FROM app.plans WHERE code IN ('ADVANCED','GUEST','BETA'));
DROP FUNCTION care_api.export_care_goals();
DROP FUNCTION care_api.observe_care_goal(uuid,uuid,jsonb);
DROP FUNCTION care_api.set_care_goal_status(uuid,integer,text);
DROP FUNCTION care_api.create_care_goal(uuid,uuid,jsonb);
DROP FUNCTION care_api.list_care_goals(uuid);
DROP TABLE app.care_goal_observations;
DROP TABLE app.care_goals;
ALTER TABLE app.emotional_records DROP COLUMN context_tags,DROP COLUMN context_analysis_allowed;
