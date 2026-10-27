-- Revert invitation name prefill without modifying patient identities or existing invitations.
CREATE OR REPLACE FUNCTION care_api.inspect_invitation(p_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app.invitations%ROWTYPE; u app.users%ROWTYPE; sender text;
BEGIN
 SELECT * INTO i FROM app.invitations WHERE token_hash=p_hash;
 IF NOT FOUND THEN RETURN jsonb_build_object('state','INVALID'); END IF;
 IF i.cancellation_reason='BETA_ENDED' THEN RETURN jsonb_build_object('state','BETA_ENDED'); END IF;
 IF i.status<>'PENDING' THEN RETURN jsonb_build_object('state',i.status); END IF;
 IF i.expires_at<=now() THEN RETURN jsonb_build_object('state','EXPIRED'); END IF;
 IF i.invitation_type='PATIENT' AND NOT app.psychologist_has_access(i.psychologist_id) THEN RETURN jsonb_build_object('state','UNAVAILABLE'); END IF;
 IF i.invitation_type='BETA' AND NOT EXISTS(SELECT 1 FROM app.users WHERE id=i.administrator_id AND role='ADMIN' AND status='ACTIVE') THEN RETURN jsonb_build_object('state','UNAVAILABLE'); END IF;
 SELECT * INTO u FROM app.users WHERE email=i.email;
 IF u.id IS NOT NULL AND u.status<>'ACTIVE' THEN RETURN jsonb_build_object('state','ACCOUNT_SUSPENDED'); END IF;
 IF u.id IS NOT NULL AND u.role<>(CASE WHEN i.invitation_type='PATIENT' THEN 'PATIENT' ELSE 'PSYCHOLOGIST' END) THEN RETURN jsonb_build_object('state','ROLE_MISMATCH'); END IF;
 SELECT display_name INTO sender FROM app.users WHERE id=i.psychologist_id;
 RETURN jsonb_build_object('state','VALID','type',i.invitation_type,'email',i.email,'hasAccount',u.id IS NOT NULL,'senderName',sender,'expiresAt',i.expires_at);
END $$;
DROP FUNCTION care_api.create_named_invitation_mail(uuid,text,text,text,uuid,jsonb);
REVOKE SELECT (suggested_patient_name) ON app.invitations FROM acolira_app;
ALTER TABLE app.invitations DROP COLUMN suggested_patient_name;
