ALTER TABLE app.invitations ALTER COLUMN psychologist_id DROP NOT NULL;
ALTER TABLE app.invitations ADD COLUMN invitation_type text NOT NULL DEFAULT 'PATIENT' CHECK(invitation_type IN ('PATIENT','BETA'));
ALTER TABLE app.invitations ADD COLUMN administrator_id uuid REFERENCES app.users(id);
ALTER TABLE app.invitations ADD COLUMN cancellation_reason text;
ALTER TABLE app.invitations ADD CONSTRAINT invitation_origin CHECK((invitation_type='PATIENT' AND psychologist_id IS NOT NULL AND administrator_id IS NULL) OR (invitation_type='BETA' AND psychologist_id IS NULL AND administrator_id IS NOT NULL));

CREATE FUNCTION care_api.inspect_invitation(p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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

-- Private capability: callable only by the reviewed registration/accept wrappers.
CREATE FUNCTION care_private.redeem_invitation(p_hash text,p_user uuid,p_link uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app.invitations%ROWTYPE; u app.users%ROWTYPE; s app.subscriptions%ROWTYPE; inspection jsonb; lim integer;
BEGIN
 -- Lock order shared with administrative bulk closure, invitation creation and capacity checks.
 PERFORM pg_advisory_xact_lock(22026);
 SELECT * INTO i FROM app.invitations WHERE token_hash=p_hash;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','INVITATION_INVALID'); END IF;
 IF i.psychologist_id IS NOT NULL THEN PERFORM 1 FROM app.users WHERE id=i.psychologist_id FOR UPDATE; END IF;
 SELECT * INTO u FROM app.users WHERE id=p_user FOR UPDATE;
 SELECT * INTO i FROM app.invitations WHERE id=i.id FOR UPDATE;
 inspection:=care_api.inspect_invitation(p_hash);
 IF inspection->>'state'<>'VALID' THEN RETURN jsonb_build_object('code','INVITATION_'||(inspection->>'state')); END IF;
 IF u.id IS NULL OR u.status<>'ACTIVE' THEN RETURN jsonb_build_object('code','INVITATION_ACCOUNT_SUSPENDED'); END IF;
 IF u.email<>i.email THEN RETURN jsonb_build_object('code','INVITATION_EMAIL_MISMATCH'); END IF;
 IF u.role<>(CASE WHEN i.invitation_type='PATIENT' THEN 'PATIENT' ELSE 'PSYCHOLOGIST' END) THEN RETURN jsonb_build_object('code','INVITATION_ROLE_MISMATCH'); END IF;
 IF i.invitation_type='PATIENT' THEN
   IF EXISTS(SELECT 1 FROM app.psychologist_patient_relationships WHERE psychologist_id=i.psychologist_id AND patient_id=u.id AND status IN ('ACTIVE','PENDING')) THEN RETURN jsonb_build_object('code','RELATIONSHIP_ALREADY_ACTIVE'); END IF;
   lim:=billing_private.patient_limit(i.psychologist_id);
   IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=i.psychologist_id AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
   INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES(p_link,i.psychologist_id,u.id,'ACTIVE',now(),now());
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'RELATIONSHIP_CREATED','relationship',p_link);
 ELSE
   SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=u.id FOR UPDATE;
   IF s.id IS NULL OR s.status='GUEST' OR (s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now()) OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=u.id AND status<>'CANCELED') OR (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=u.id AND status='ACTIVE')>4 THEN RETURN jsonb_build_object('code','BETA_CHANGE_NOT_ALLOWED'); END IF;
   UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000106',status='BETA',amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL,current_checkout_id=NULL,updated_at=now() WHERE psychologist_id=u.id;
   UPDATE app.psychologist_profiles SET patient_limit=4 WHERE user_id=u.id;
   INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES(u.id,true) ON CONFLICT(psychologist_id) DO UPDATE SET enabled=true,updated_at=now();
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'BETA_INVITATION_ACTIVATED','subscription',u.id);
 END IF;
 -- Possession of the single-use invitation proves its exact destination address.
 UPDATE app.users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=u.id;
 UPDATE app.invitations SET status='ACCEPTED',accepted_at=now() WHERE id=i.id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'INVITATION_ACCEPTED','invitation',i.id);
 RETURN jsonb_build_object('id',i.id);
END $$;

CREATE FUNCTION care_api.redeem_invitation(p_hash text,p_link uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')) THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
 RETURN care_private.redeem_invitation(p_hash,app.current_user_id(),p_link);
END $$;

CREATE FUNCTION auth_api.register_invitation(p_hash text,p_user uuid,p_name text,p_password text,p_link uuid,p_session uuid,p_refresh text,p_expires timestamptz) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i app.invitations%ROWTYPE; result jsonb; role_name text; session_row record;
BEGIN
 PERFORM pg_advisory_xact_lock(22026);
 SELECT * INTO i FROM app.invitations WHERE token_hash=p_hash;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','INVITATION_INVALID'); END IF;
 result:=care_api.inspect_invitation(p_hash);
 IF result->>'state'<>'VALID' THEN RETURN jsonb_build_object('code','INVITATION_'||(result->>'state')); END IF;
 IF EXISTS(SELECT 1 FROM app.users WHERE email=i.email) THEN RETURN jsonb_build_object('code','INVITATION_LOGIN_REQUIRED'); END IF;
 IF p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 100 OR p_password IS NULL OR p_password NOT LIKE '$argon2id$%' THEN RETURN jsonb_build_object('code','VALIDATION_ERROR'); END IF;
 role_name:=CASE WHEN i.invitation_type='PATIENT' THEN 'PATIENT' ELSE 'PSYCHOLOGIST' END;
 BEGIN
   PERFORM auth_api.register_user(p_user,i.email,role_name,p_name,p_password);
   IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=p_user AND email=i.email) THEN RETURN jsonb_build_object('code','INVITATION_LOGIN_REQUIRED'); END IF;
   result:=care_private.redeem_invitation(p_hash,p_user,p_link);
   IF result ? 'code' THEN RAISE EXCEPTION USING ERRCODE='P0001',MESSAGE=result->>'code'; END IF;
   SELECT * INTO session_row FROM auth_api.create_session(p_user,p_password,p_session,p_refresh,p_expires);
   IF session_row.session_id IS NULL THEN RAISE EXCEPTION 'INVITATION_UNAVAILABLE' USING ERRCODE='P0001'; END IF;
   RETURN to_jsonb(session_row);
 EXCEPTION WHEN SQLSTATE 'P0001' THEN RETURN jsonb_build_object('code',SQLERRM);
 END;
END $$;

CREATE FUNCTION admin_api.create_beta_invitation(p_id uuid,p_email text,p_hash text,p_job uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 PERFORM pg_advisory_xact_lock(22026);
 INSERT INTO app.invitations(id,email,token_hash,invitation_type,administrator_id,expires_at) VALUES(p_id,p_email,p_hash,'BETA',app.current_user_id(),now()+interval '24 hours');
 INSERT INTO care_private.mail_outbox(id,user_id,kind,invitation_id,token_hash,payload_encrypted,expires_at) VALUES(p_job,app.current_user_id(),'invitation',p_id,p_hash,p_payload,now()+interval '24 hours');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'BETA_INVITATION_CREATED','invitation',p_id);
 RETURN jsonb_build_object('id',p_id);
END $$;

REVOKE ALL ON FUNCTION care_api.inspect_invitation(text),care_private.redeem_invitation(text,uuid,uuid),care_api.redeem_invitation(text,uuid),auth_api.register_invitation(text,uuid,text,text,uuid,uuid,text,timestamptz),admin_api.create_beta_invitation(uuid,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.inspect_invitation(text),care_api.redeem_invitation(text,uuid),auth_api.register_invitation(text,uuid,text,text,uuid,uuid,text,timestamptz),admin_api.create_beta_invitation(uuid,text,text,uuid,jsonb) TO acolira_app;

CREATE OR REPLACE FUNCTION care_private.mail_valid(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM care_private.mail_outbox j JOIN app.users u ON u.id=j.user_id
 WHERE j.id=p_id AND u.status='ACTIVE' AND (
 (j.kind='verify-email' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email_verified_at IS NULL AND EXISTS(SELECT 1 FROM auth_private.email_verification_tokens t WHERE t.user_id=u.id AND t.token_hash=j.token_hash AND t.used_at IS NULL AND t.expires_at>now())) OR
 (j.kind='invitation' AND EXISTS(SELECT 1 FROM app.invitations i WHERE i.id=j.invitation_id AND i.token_hash=j.token_hash AND i.status='PENDING' AND i.expires_at>now() AND ((i.invitation_type='PATIENT' AND i.psychologist_id=u.id AND app.psychologist_has_access(u.id)) OR (i.invitation_type='BETA' AND i.administrator_id=u.id AND u.role='ADMIN'))))))
$$;

-- Existing admin close semantics preserved; outstanding invitations close atomically too.
CREATE FUNCTION care_private.close_beta_invitations() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.action='ADMIN_BETA_ENDED_BULK' THEN
   UPDATE app.invitations SET status='CANCELED',cancellation_reason='BETA_ENDED' WHERE invitation_type='BETA' AND status='PENDING';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION care_private.close_beta_invitations() FROM PUBLIC;
CREATE TRIGGER close_beta_invites AFTER INSERT ON app.audit_logs FOR EACH ROW EXECUTE FUNCTION care_private.close_beta_invitations();

CREATE FUNCTION care_private.audit_invitation_mail() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind='invitation' AND NEW.status IS DISTINCT FROM OLD.status AND NEW.status IN ('DELIVERED','EXPIRED') THEN
 INSERT INTO app.audit_logs(action,resource_type,resource_id) VALUES('INVITATION_MAIL_'||NEW.status,'invitation',NEW.invitation_id);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION care_private.audit_invitation_mail() FROM PUBLIC;
CREATE TRIGGER audit_invitation_delivery AFTER UPDATE ON care_private.mail_outbox FOR EACH ROW EXECUTE FUNCTION care_private.audit_invitation_mail();
CREATE OR REPLACE FUNCTION admin_api.cancel_invitation(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psychologist uuid;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT psychologist_id INTO psychologist FROM app.invitations WHERE id=p_id;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(22026);
 PERFORM 1 FROM app.users WHERE id=psychologist FOR UPDATE;
 UPDATE app.invitations SET status='CANCELED' WHERE id=p_id AND status='PENDING';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_INVITATION_REVOKED','invitation',p_id);
 RETURN true;
END $$;
