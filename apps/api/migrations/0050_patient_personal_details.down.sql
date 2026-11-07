-- Destructive rollback: removes any personal fields saved after 0050.
REVOKE ALL ON FUNCTION care_api.update_own_patient_details(text,text,text,text) FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.read_own_patient_details() FROM acolira_app;
DROP FUNCTION care_api.update_own_patient_details(text,text,text,text);
DROP FUNCTION care_api.read_own_patient_details();
DROP TABLE care_private.patient_personal_details;
