-- Analytics aggregates run as the runtime under the existing record RLS.
-- This definer only writes a fixed, content-free audit event after live authorization.
CREATE FUNCTION care_api.audit_analytics(p_patient uuid,p_advanced boolean) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_advanced IS NULL OR NOT app.can_access_patient(p_patient)
  OR (p_advanced AND NOT billing_api.has_feature(app.current_user_id(),'ADVANCED_ANALYTICS')) THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),CASE WHEN p_advanced THEN 'ADVANCED_ANALYTICS_READ' ELSE 'ANALYTICS_SUMMARY_READ' END,'patient',p_patient);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION care_api.audit_analytics(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.audit_analytics(uuid,boolean) TO acolira_app;
