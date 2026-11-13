-- Reversao da 0074. O que se perde: os impedimentos de reativacao (account_reactivation_holds). A elegibilidade de
-- account_recovery_cycle volta a definicao da 0073 (baseada no log de auditoria) e set_user_status volta a da 0007.
CREATE OR REPLACE FUNCTION auth_private.account_recovery_cycle(p_user uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT c.requested_at FROM app.users u JOIN auth_private.account_closures c ON c.user_id=u.id
 WHERE u.id=p_user AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.status='BLOCKED' AND c.status='DEACTIVATED' AND now()<=c.recovery_deadline_at
 AND NOT EXISTS(SELECT 1 FROM app.audit_logs a WHERE a.resource_type='user' AND a.resource_id=u.id AND a.action='ADMIN_ACCOUNT_BLOCKED' AND a.created_at>=c.requested_at)
$$;
CREATE OR REPLACE FUNCTION admin_api.set_user_status(p_user uuid,p_status text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('ACTIVE','BLOCKED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 -- Administrative identities are managed through the trusted provisioning procedure.
 UPDATE app.users SET status=p_status,updated_at=now() WHERE id=p_user AND role IN ('PATIENT','PSYCHOLOGIST');
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_ACCOUNT_'||p_status,'user',p_user);
 RETURN true;
END $$;
DROP TABLE auth_private.account_reactivation_holds;
