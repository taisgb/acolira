-- Fixed content-free audit only. No privileged reads or aggregate function.
CREATE FUNCTION care_api.audit_report(p_patient uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.can_access_patient(p_patient)
  OR NOT billing_api.has_feature(app.current_user_id(),'PDF_REPORTS') THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PDF_REPORT_DATA_READ','patient',p_patient);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION care_api.audit_report(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.audit_report(uuid) TO acolira_app;
