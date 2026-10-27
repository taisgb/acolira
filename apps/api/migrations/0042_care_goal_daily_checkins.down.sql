DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM app.care_goal_observations WHERE checkin_date IS NOT NULL) THEN
   RAISE EXCEPTION 'Cannot rollback: daily clinical check-ins exist';
 END IF;
END $$;
REVOKE ALL ON FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb) FROM acolira_app;
DROP FUNCTION care_api.checkin_care_goal(uuid,uuid,date,jsonb);
DROP INDEX app.care_goal_daily_checkin_once;
ALTER TABLE app.care_goal_observations DROP COLUMN checkin_date;
