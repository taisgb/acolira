-- Roll back the new controls. Patient opt-in values are intentionally discarded.
DROP TRIGGER IF EXISTS patient_push_opt_in ON auth_private.push_outbox;
DROP FUNCTION IF EXISTS auth_private.require_patient_push_opt_in();
DROP FUNCTION IF EXISTS auth_api.set_patient_push_preference(text,boolean);
DROP FUNCTION IF EXISTS auth_api.patient_push_preferences();
DELETE FROM auth_private.notification_preferences
WHERE kind IN ('GOAL','ACTIVITY','INVITATION');
ALTER TABLE auth_private.notification_preferences
  DROP CONSTRAINT notification_preferences_kind_check;
ALTER TABLE auth_private.notification_preferences
  ADD CONSTRAINT notification_preferences_kind_check
  CHECK(kind IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN'));
-- Deliberately does not resurrect canceled push jobs.
