-- Destructive rollback. Export or preserve photos before running this file.
REVOKE ALL ON FUNCTION care_api.visible_patient_photo_ids() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.read_patient_photo(uuid) FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.own_patient_photo_status() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.clear_own_patient_photo() FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.set_own_patient_photo(bytea) FROM acolira_app;
DROP FUNCTION care_api.visible_patient_photo_ids();
DROP FUNCTION care_api.read_patient_photo(uuid);
DROP FUNCTION care_api.own_patient_photo_status();
DROP FUNCTION care_api.clear_own_patient_photo();
DROP FUNCTION care_api.set_own_patient_photo(bytea);
DROP TABLE care_private.patient_photos;
