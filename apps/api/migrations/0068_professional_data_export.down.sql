REVOKE ALL ON FUNCTION care_api.export_own_photo_metadata(),auth_api.export_own_push_devices(),auth_api.export_own_account_events() FROM acolira_app;
DROP FUNCTION care_api.export_own_photo_metadata(),auth_api.export_own_push_devices(),auth_api.export_own_account_events();
CREATE OR REPLACE FUNCTION auth_api.audit_data_export(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT app.is_active_actor('PATIENT') OR NOT auth_api.account_guard(p_hash) THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PERSONAL_DATA_EXPORTED','user',app.current_user_id());RETURN true;
END $$;
