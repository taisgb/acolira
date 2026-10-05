CREATE TABLE care_private.mail_outbox (
 id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES app.users(id),kind text NOT NULL CHECK(kind IN ('verify-email','invitation')),
 invitation_id uuid REFERENCES app.invitations(id),token_hash text NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 payload_encrypted jsonb,status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELIVERED','CANCELED','EXPIRED','FAILED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),claim_id uuid,lease_until timestamptz,
 available_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((claim_id IS NULL)=(lease_until IS NULL)),CHECK((status='PENDING')=(payload_encrypted IS NOT NULL)),
 CHECK((kind='invitation')=(invitation_id IS NOT NULL)),CHECK(status='PENDING' OR claim_id IS NULL)
);
ALTER TABLE care_private.mail_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.mail_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.mail_outbox TO acolira_migrator USING(true) WITH CHECK(true);
CREATE INDEX care_mail_due ON care_private.mail_outbox(available_at,id) WHERE status='PENDING';

CREATE FUNCTION care_api.issue_verification_mail(p_hash text,p_job uuid,p_payload jsonb,p_email text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM app.users WHERE id=app.current_user_id() AND email=p_email AND role IN ('PATIENT','PSYCHOLOGIST') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT care_api.issue_verification(p_hash) THEN RETURN false; END IF;
 UPDATE care_private.mail_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=app.current_user_id() AND kind='verify-email' AND status='PENDING';
 INSERT INTO care_private.mail_outbox(id,user_id,kind,token_hash,payload_encrypted,expires_at)
 VALUES(p_job,app.current_user_id(),'verify-email',p_hash,p_payload,now()+interval '30 minutes');
 RETURN true;
END $$;
CREATE FUNCTION care_api.create_invitation_mail(p_id uuid,p_email text,p_hash text,p_job uuid,p_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 result:=care_api.create_invitation(p_id,p_email,p_hash);
 IF result ? 'code' THEN RETURN result; END IF;
 INSERT INTO care_private.mail_outbox(id,user_id,kind,invitation_id,token_hash,payload_encrypted,expires_at)
 VALUES(p_job,app.current_user_id(),'invitation',p_id,p_hash,p_payload,now()+interval '24 hours');
 RETURN result;
END $$;

CREATE FUNCTION care_private.mail_valid(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM care_private.mail_outbox j JOIN app.users u ON u.id=j.user_id
 WHERE j.id=p_id AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND (
 (j.kind='verify-email' AND u.email_verified_at IS NULL AND EXISTS(SELECT 1 FROM auth_private.email_verification_tokens t WHERE t.user_id=u.id AND t.token_hash=j.token_hash AND t.used_at IS NULL AND t.expires_at>now())) OR
 (j.kind='invitation' AND u.role='PSYCHOLOGIST' AND u.email_verified_at IS NOT NULL AND app.psychologist_has_access(u.id) AND EXISTS(SELECT 1 FROM app.invitations i WHERE i.id=j.invitation_id AND i.psychologist_id=u.id AND i.token_hash=j.token_hash AND i.status='PENDING' AND i.expires_at>now()))))
$$;
CREATE FUNCTION care_api.claim_mail(p_claim uuid) RETURNS TABLE(id uuid,user_id uuid,kind text,payload_encrypted jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE selected_id uuid;
BEGIN
 IF p_claim IS NULL THEN RAISE EXCEPTION 'claim required' USING ERRCODE='23514'; END IF;
 UPDATE care_private.mail_outbox j SET status=CASE WHEN j.expires_at<=now() THEN 'EXPIRED' WHEN NOT care_private.mail_valid(j.id) THEN 'CANCELED' ELSE 'FAILED' END,
 payload_encrypted=NULL,claim_id=NULL,lease_until=NULL
 WHERE j.status='PENDING' AND (j.lease_until IS NULL OR j.lease_until<=now()) AND (j.expires_at<=now() OR j.attempts>=5 OR NOT care_private.mail_valid(j.id));
 SELECT j.id INTO selected_id FROM care_private.mail_outbox j WHERE j.status='PENDING' AND j.available_at<=now() AND (j.lease_until IS NULL OR j.lease_until<=now()) ORDER BY j.available_at,j.id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF selected_id IS NULL THEN RETURN; END IF;
 RETURN QUERY UPDATE care_private.mail_outbox j SET claim_id=p_claim,lease_until=now()+interval '2 minutes',attempts=j.attempts+1 WHERE j.id=selected_id RETURNING j.id,j.user_id,j.kind,j.payload_encrypted;
END $$;
CREATE FUNCTION care_api.prepare_mail(p_id uuid,p_claim uuid,p_email text,p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.mail_outbox%ROWTYPE; recipient text;
BEGIN
 SELECT * INTO j FROM care_private.mail_outbox WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS NULL OR j.claim_id IS DISTINCT FROM p_claim OR j.status<>'PENDING' OR j.lease_until<=now() THEN RETURN false; END IF;
 IF j.kind='verify-email' THEN SELECT email INTO recipient FROM app.users WHERE id=j.user_id;
 ELSE SELECT email INTO recipient FROM app.invitations WHERE id=j.invitation_id; END IF;
 IF j.expires_at<=now() OR NOT care_private.mail_valid(j.id) OR p_hash IS DISTINCT FROM j.token_hash OR p_email IS DISTINCT FROM recipient THEN
 UPDATE care_private.mail_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=j.id;RETURN false;
 END IF;
 RETURN true;
END $$;
CREATE FUNCTION care_api.finish_mail(p_id uuid,p_claim uuid,p_success boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.mail_outbox%ROWTYPE; result text;
BEGIN
 SELECT * INTO j FROM care_private.mail_outbox WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS NULL OR j.claim_id IS DISTINCT FROM p_claim OR j.status<>'PENDING' OR j.lease_until<=now() THEN RETURN 'SKIPPED'; END IF;
 IF p_success IS NULL THEN RAISE EXCEPTION 'outcome required' USING ERRCODE='23514'; END IF;
 result:=CASE WHEN p_success THEN 'DELIVERED' WHEN j.expires_at<=now() THEN 'EXPIRED' WHEN NOT care_private.mail_valid(j.id) THEN 'CANCELED' WHEN j.attempts>=5 THEN 'FAILED' ELSE 'PENDING' END;
 UPDATE care_private.mail_outbox SET status=result,payload_encrypted=CASE WHEN result='PENDING' THEN payload_encrypted ELSE NULL END,claim_id=NULL,lease_until=NULL,
 available_at=now()+CASE j.attempts WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes' WHEN 3 THEN interval '15 minutes' ELSE interval '1 hour' END WHERE id=j.id;
 IF result IN ('FAILED','EXPIRED') THEN INSERT INTO app.audit_logs(action,resource_type,resource_id) VALUES('CARE_MAIL_'||result,'mail_job',j.id); END IF;
 RETURN result;
END $$;
REVOKE EXECUTE ON FUNCTION care_api.issue_verification(text),care_api.create_invitation(uuid,text,text) FROM acolira_app;
REVOKE ALL ON FUNCTION care_api.issue_verification_mail(text,uuid,jsonb,text),care_api.create_invitation_mail(uuid,text,text,uuid,jsonb),care_private.mail_valid(uuid),care_api.claim_mail(uuid),care_api.prepare_mail(uuid,uuid,text,text),care_api.finish_mail(uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.issue_verification_mail(text,uuid,jsonb,text),care_api.create_invitation_mail(uuid,text,text,uuid,jsonb),care_api.claim_mail(uuid),care_api.prepare_mail(uuid,uuid,text,text),care_api.finish_mail(uuid,uuid,boolean) TO acolira_app;
