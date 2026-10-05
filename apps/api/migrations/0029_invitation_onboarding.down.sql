DO $$ BEGIN IF EXISTS(SELECT 1 FROM app.invitations WHERE invitation_type='BETA') THEN RAISE EXCEPTION 'Remove or archive beta invitation records before rollback'; END IF; END $$;
DROP TRIGGER audit_invitation_delivery ON care_private.mail_outbox;
DROP FUNCTION care_private.audit_invitation_mail();
DROP TRIGGER close_beta_invites ON app.audit_logs;
DROP FUNCTION care_private.close_beta_invitations();
DROP FUNCTION admin_api.create_beta_invitation(uuid,text,text,uuid,jsonb);
DROP FUNCTION auth_api.register_invitation(text,uuid,text,text,uuid,uuid,text,timestamptz);
DROP FUNCTION care_api.redeem_invitation(text,uuid);
DROP FUNCTION care_private.redeem_invitation(text,uuid,uuid);
DROP FUNCTION care_api.inspect_invitation(text);
CREATE OR REPLACE FUNCTION care_private.mail_valid(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM care_private.mail_outbox j JOIN app.users u ON u.id=j.user_id
 WHERE j.id=p_id AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND (
 (j.kind='verify-email' AND u.email_verified_at IS NULL AND EXISTS(SELECT 1 FROM auth_private.email_verification_tokens t WHERE t.user_id=u.id AND t.token_hash=j.token_hash AND t.used_at IS NULL AND t.expires_at>now())) OR
 (j.kind='invitation' AND u.role='PSYCHOLOGIST' AND u.email_verified_at IS NOT NULL AND app.psychologist_has_access(u.id) AND EXISTS(SELECT 1 FROM app.invitations i WHERE i.id=j.invitation_id AND i.psychologist_id=u.id AND i.token_hash=j.token_hash AND i.status='PENDING' AND i.expires_at>now()))))
$$;
ALTER TABLE app.invitations DROP CONSTRAINT invitation_origin, DROP COLUMN cancellation_reason, DROP COLUMN administrator_id, DROP COLUMN invitation_type;
ALTER TABLE app.invitations ALTER COLUMN psychologist_id SET NOT NULL;
CREATE OR REPLACE FUNCTION admin_api.cancel_invitation(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psychologist uuid;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT psychologist_id INTO psychologist FROM app.invitations WHERE id=p_id;
 IF psychologist IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM app.users WHERE id=psychologist FOR UPDATE;
 UPDATE app.invitations SET status='CANCELED' WHERE id=p_id AND status='PENDING';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_INVITATION_REVOKED','invitation',p_id);
 RETURN true;
END $$;
