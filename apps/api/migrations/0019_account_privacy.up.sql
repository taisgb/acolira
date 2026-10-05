CREATE TABLE auth_private.email_changes (
 user_id uuid PRIMARY KEY REFERENCES app.users(id),token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 new_email text NOT NULL,previous_email text NOT NULL,credential_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,used_at timestamptz,
 CHECK(new_email=lower(btrim(new_email))),CHECK(expires_at>created_at)
);
CREATE TABLE auth_private.account_outbox (
 id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES app.users(id),kind text NOT NULL CHECK(kind IN ('confirm-email-change','email-change-requested','email-changed','account-closed')),
 payload_encrypted jsonb,status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELIVERED','CANCELED','EXPIRED','FAILED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),claim_id uuid,lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),available_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,
 CHECK((status='PENDING')=(payload_encrypted IS NOT NULL)),CHECK(expires_at>created_at)
);
CREATE INDEX account_outbox_pending ON auth_private.account_outbox(available_at,created_at) WHERE status='PENDING';
CREATE TABLE auth_private.account_closures(user_id uuid PRIMARY KEY REFERENCES app.users(id),requested_at timestamptz NOT NULL DEFAULT now(),status text NOT NULL DEFAULT 'DEACTIVATED' CHECK(status='DEACTIVATED'));
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['email_changes','account_outbox','account_closures'] LOOP
 EXECUTE format('ALTER TABLE auth_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE auth_private.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY migration_owner ON auth_private.%I TO acolira_migrator USING(true) WITH CHECK(true)',t);
END LOOP; END $$;
CREATE FUNCTION auth_api.account_guard(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM app.users WHERE id=app.current_user_id() AND role=app.current_app_role() AND role IN ('PATIENT','PSYCHOLOGIST') AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN EXISTS(SELECT 1 FROM auth_private.credentials WHERE user_id=app.current_user_id() AND password_hash=p_hash AND (locked_until IS NULL OR locked_until<=now()))
 AND EXISTS(SELECT 1 FROM app.sessions WHERE id=nullif(current_setting('app.session_id',true),'')::uuid AND user_id=app.current_user_id() AND revoked_at IS NULL AND expires_at>now());
END $$;
CREATE FUNCTION auth_private.cancel_account_challenges() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid; BEGIN
 IF TG_TABLE_NAME='users' THEN uid=NEW.id; ELSE uid=NEW.user_id; END IF;
 UPDATE auth_private.email_changes SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=uid AND kind='confirm-email-change' AND status='PENDING';
 RETURN NEW;
END $$;
CREATE TRIGGER cancel_account_password AFTER UPDATE OF password_hash ON auth_private.credentials FOR EACH ROW WHEN(OLD.password_hash IS DISTINCT FROM NEW.password_hash) EXECUTE FUNCTION auth_private.cancel_account_challenges();
CREATE TRIGGER cancel_account_identity AFTER UPDATE OF email,status,role ON app.users FOR EACH ROW WHEN(OLD.email IS DISTINCT FROM NEW.email OR OLD.status IS DISTINCT FROM NEW.status OR OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION auth_private.cancel_account_challenges();
CREATE TRIGGER invalidate_recovery_email AFTER UPDATE OF email ON app.users FOR EACH ROW WHEN(OLD.email IS DISTINCT FROM NEW.email) EXECUTE FUNCTION auth_private.invalidate_recovery();
CREATE FUNCTION auth_api.request_email_change(p_hash text,p_email text,p_token text,p_job uuid,p_payload jsonb,p_notice uuid,p_notice_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE; BEGIN
 IF NOT auth_api.account_guard(p_hash) THEN RETURN false; END IF;
 SELECT * INTO u FROM app.users WHERE id=app.current_user_id();
 UPDATE auth_private.email_changes SET used_at=now() WHERE user_id=u.id AND used_at IS NULL;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=u.id AND kind='confirm-email-change' AND status='PENDING';
 -- Same external acceptance for occupied/same addresses; no account enumeration.
 IF p_email IS NULL OR p_email<>lower(btrim(p_email)) OR EXISTS(SELECT 1 FROM app.users WHERE email=p_email) THEN RETURN true; END IF;
 INSERT INTO auth_private.email_changes(user_id,token_hash,new_email,previous_email,credential_hash,expires_at) VALUES(u.id,p_token,p_email,u.email,p_hash,now()+interval '30 minutes')
 ON CONFLICT(user_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,new_email=EXCLUDED.new_email,previous_email=EXCLUDED.previous_email,credential_hash=EXCLUDED.credential_hash,created_at=now(),expires_at=EXCLUDED.expires_at,used_at=NULL;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_job,u.id,'confirm-email-change',p_payload,now()+interval '30 minutes'),(p_notice,u.id,'email-change-requested',p_notice_payload,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'EMAIL_CHANGE_REQUESTED','user',u.id);RETURN true;
END $$;
CREATE FUNCTION auth_api.confirm_email_change(p_token text,p_notice uuid,p_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE;t auth_private.email_changes%ROWTYPE; BEGIN
 SELECT * INTO u FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
 SELECT * INTO t FROM auth_private.email_changes WHERE user_id=u.id FOR UPDATE;
 IF t.user_id IS NULL OR t.token_hash IS DISTINCT FROM p_token OR t.used_at IS NOT NULL OR t.expires_at<=now() OR u.email<>t.previous_email OR NOT auth_api.account_guard(t.credential_hash) THEN RETURN false; END IF;
 UPDATE app.users SET email=t.new_email,email_verified_at=now(),updated_at=now() WHERE id=u.id;
 UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE user_id=u.id AND used_at IS NULL;
 UPDATE app.invitations SET status='CANCELED' WHERE email=u.email AND status='PENDING';
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=u.id AND revoked_at IS NULL;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,u.id,'email-changed',p_payload,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'EMAIL_CHANGED','user',u.id);RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $$;
CREATE FUNCTION auth_api.claim_account_mail(p_claim uuid) RETURNS TABLE(id uuid,user_id uuid,kind text,payload_encrypted jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.account_outbox%ROWTYPE; BEGIN
 UPDATE auth_private.account_outbox o SET status=CASE WHEN o.expires_at<=now() THEN 'EXPIRED' ELSE 'FAILED' END,payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE o.status='PENDING' AND (o.expires_at<=now() OR(o.attempts>=5 AND(o.lease_until IS NULL OR o.lease_until<=now())));
 SELECT * INTO job FROM auth_private.account_outbox o WHERE o.status='PENDING' AND o.available_at<=now() AND o.expires_at>now() AND o.attempts<5 AND(o.lease_until IS NULL OR o.lease_until<=now()) ORDER BY o.created_at,o.id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF job.id IS NULL THEN RETURN; END IF;
 UPDATE auth_private.account_outbox o SET attempts=o.attempts+1,claim_id=p_claim,lease_until=now()+interval '2 minutes' WHERE o.id=job.id;
 RETURN QUERY SELECT job.id,job.user_id,job.kind,job.payload_encrypted;
END $$;
CREATE FUNCTION auth_api.prepare_account_mail(p_job uuid,p_claim uuid,p_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.account_outbox%ROWTYPE; BEGIN
 SELECT * INTO job FROM auth_private.account_outbox WHERE id=p_job AND claim_id=p_claim AND status='PENDING' AND lease_until>now() AND expires_at>now() FOR UPDATE;
 IF job.id IS NULL THEN RETURN false; END IF;
 IF job.kind<>'confirm-email-change' THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM auth_private.email_changes t JOIN app.users u ON u.id=t.user_id JOIN auth_private.credentials c ON c.user_id=u.id WHERE u.id=job.user_id AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email=t.previous_email AND c.password_hash=t.credential_hash AND t.token_hash=p_token AND t.used_at IS NULL AND t.expires_at>now()) THEN RETURN true; END IF;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=p_job;RETURN false;
END $$;
CREATE FUNCTION auth_api.finish_account_mail(p_job uuid,p_claim uuid,p_sent boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN UPDATE auth_private.account_outbox SET status=CASE WHEN p_sent THEN 'DELIVERED' WHEN attempts>=5 THEN 'FAILED' ELSE 'PENDING' END,payload_encrypted=CASE WHEN p_sent OR attempts>=5 THEN NULL ELSE payload_encrypted END,claim_id=NULL,lease_until=NULL,available_at=now()+interval '1 minute' WHERE id=p_job AND claim_id=p_claim AND status='PENDING'; END $$;
CREATE FUNCTION auth_api.audit_data_export(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT app.is_active_actor('PATIENT') OR NOT auth_api.account_guard(p_hash) THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PERSONAL_DATA_EXPORTED','user',app.current_user_id());RETURN true;
END $$;
CREATE FUNCTION auth_api.close_account(p_hash text,p_notice uuid,p_payload jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();r record; BEGIN
 -- Lock professionals before relationships, as existing care/billing commands do.
 FOR r IN SELECT DISTINCT psychologist_id FROM app.psychologist_patient_relationships WHERE patient_id=uid AND status IN ('ACTIVE','PENDING') ORDER BY psychologist_id LOOP PERFORM 1 FROM app.users WHERE id=r.psychologist_id FOR UPDATE; END LOOP;
 IF NOT auth_api.account_guard(p_hash) THEN RETURN 'INVALID_CREDENTIALS'; END IF;
 IF EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=uid AND p.kind='PAID' AND (s.status IN ('ACTIVE','PAST_DUE','SUSPENDED') OR s.current_period_end>now())) OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=uid AND status<>'CANCELED') THEN RETURN 'ACCOUNT_HAS_BILLING_OBLIGATIONS'; END IF;
 INSERT INTO auth_private.account_closures(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
 UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=greatest(now(),started_at),updated_at=now() WHERE (patient_id=uid OR psychologist_id=uid) AND status IN ('ACTIVE','PENDING');
 UPDATE app.consents SET revoked_at=now() WHERE revoked_at IS NULL AND relationship_id IN(SELECT id FROM app.psychologist_patient_relationships WHERE patient_id=uid OR psychologist_id=uid);
 UPDATE app.invitations SET status='CANCELED' WHERE psychologist_id=uid AND status='PENDING';
 UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 UPDATE app.users SET status='BLOCKED',updated_at=now() WHERE id=uid;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,uid,'account-closed',p_payload,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'ACCOUNT_DEACTIVATED_BY_OWNER','user',uid);RETURN 'DEACTIVATED';
END $$;
-- A generic administrative unblock must not reopen a self-closed account.
CREATE FUNCTION auth_private.guard_closed_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NEW.status='ACTIVE' AND EXISTS(SELECT 1 FROM auth_private.account_closures WHERE user_id=NEW.id) THEN RAISE EXCEPTION 'Account closure requires reviewed restoration' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
CREATE TRIGGER guard_closed_account BEFORE UPDATE OF status ON app.users FOR EACH ROW EXECUTE FUNCTION auth_private.guard_closed_account();
REVOKE ALL ON FUNCTION auth_api.account_guard(text),auth_api.request_email_change(text,text,text,uuid,jsonb,uuid,jsonb),auth_api.confirm_email_change(text,uuid,jsonb),auth_api.claim_account_mail(uuid),auth_api.prepare_account_mail(uuid,uuid,text),auth_api.finish_account_mail(uuid,uuid,boolean),auth_api.audit_data_export(text),auth_api.close_account(text,uuid,jsonb),auth_private.cancel_account_challenges(),auth_private.guard_closed_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.account_guard(text),auth_api.request_email_change(text,text,text,uuid,jsonb,uuid,jsonb),auth_api.confirm_email_change(text,uuid,jsonb),auth_api.claim_account_mail(uuid),auth_api.prepare_account_mail(uuid,uuid,text),auth_api.finish_account_mail(uuid,uuid,boolean),auth_api.audit_data_export(text),auth_api.close_account(text,uuid,jsonb) TO acolira_app;
