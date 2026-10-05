CREATE TABLE auth_private.recovery_requests (
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[a-f0-9]{64}$'),
 window_started_at timestamptz NOT NULL DEFAULT now(), last_requested_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 1 CHECK(attempts BETWEEN 1 AND 3)
);
CREATE TABLE auth_private.recovery_outbox (
 id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), user_id uuid REFERENCES app.users(id),
 kind text NOT NULL CHECK(kind IN ('reset-password','password-changed')), payload_encrypted jsonb,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELIVERED','CANCELED','EXPIRED','FAILED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5), claim_id uuid, lease_until timestamptz,
 available_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((status='PENDING')=(payload_encrypted IS NOT NULL)), CHECK(expires_at>created_at)
);
CREATE INDEX recovery_outbox_pending ON auth_private.recovery_outbox(available_at,created_at) WHERE status='PENDING';
CREATE TABLE auth_private.password_reset_tokens (
 user_id uuid PRIMARY KEY REFERENCES app.users(id), token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 job_id uuid REFERENCES auth_private.recovery_outbox(id) ON DELETE SET NULL, expires_at timestamptz NOT NULL, used_at timestamptz
);
ALTER TABLE auth_private.recovery_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.recovery_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE auth_private.recovery_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.recovery_outbox FORCE ROW LEVEL SECURITY;
ALTER TABLE auth_private.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.password_reset_tokens FORCE ROW LEVEL SECURITY;
CREATE POLICY recovery_requests_owner ON auth_private.recovery_requests TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY recovery_outbox_owner ON auth_private.recovery_outbox TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY password_reset_owner ON auth_private.password_reset_tokens TO acolira_migrator USING(true) WITH CHECK(true);

-- Account lookup and SMTP are deliberately absent from the public request path.
CREATE FUNCTION auth_api.request_recovery(p_email_hash text,p_job uuid,p_encrypted jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE bucket auth_private.recovery_requests%ROWTYPE; inserted text;
BEGIN
 INSERT INTO auth_private.recovery_requests(email_hash) VALUES(p_email_hash) ON CONFLICT DO NOTHING RETURNING email_hash INTO inserted;
 SELECT * INTO bucket FROM auth_private.recovery_requests WHERE email_hash=p_email_hash FOR UPDATE;
 IF inserted IS NULL THEN
  IF bucket.last_requested_at>now()-interval '1 minute' OR (bucket.window_started_at>now()-interval '1 hour' AND bucket.attempts>=3) THEN RETURN; END IF;
  UPDATE auth_private.recovery_requests SET attempts=CASE WHEN window_started_at<=now()-interval '1 hour' THEN 1 ELSE attempts+1 END,
   window_started_at=CASE WHEN window_started_at<=now()-interval '1 hour' THEN now() ELSE window_started_at END,last_requested_at=now() WHERE email_hash=p_email_hash;
 END IF;
 INSERT INTO auth_private.recovery_outbox(id,kind,payload_encrypted,expires_at) VALUES(p_job,'reset-password',p_encrypted,now()+interval '30 minutes');
END $$;

CREATE FUNCTION auth_api.claim_recovery(p_claim uuid) RETURNS TABLE(id uuid,kind text,payload_encrypted jsonb) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.recovery_outbox%ROWTYPE;
BEGIN
 UPDATE auth_private.recovery_outbox SET status=CASE WHEN expires_at<=now() THEN 'EXPIRED' ELSE 'FAILED' END,payload_encrypted=NULL,claim_id=NULL,lease_until=NULL
 WHERE status='PENDING' AND (expires_at<=now() OR (attempts>=5 AND (lease_until IS NULL OR lease_until<=now())));
 DELETE FROM auth_private.password_reset_tokens WHERE expires_at<now()-interval '1 day';
 DELETE FROM auth_private.recovery_outbox target WHERE target.id IN (SELECT o.id FROM auth_private.recovery_outbox o WHERE o.status<>'PENDING' AND o.created_at<now()-interval '1 day' LIMIT 1000);
 DELETE FROM auth_private.recovery_requests WHERE email_hash IN (SELECT r.email_hash FROM auth_private.recovery_requests r WHERE r.last_requested_at<now()-interval '1 day' LIMIT 1000);
 SELECT * INTO job FROM auth_private.recovery_outbox o WHERE o.status='PENDING' AND o.available_at<=now() AND o.expires_at>now() AND o.attempts<5 AND (o.lease_until IS NULL OR o.lease_until<=now()) ORDER BY o.created_at,o.id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF job.id IS NULL THEN RETURN; END IF;
 UPDATE auth_private.recovery_outbox SET attempts=attempts+1,claim_id=p_claim,lease_until=now()+interval '2 minutes' WHERE auth_private.recovery_outbox.id=job.id;
 RETURN QUERY SELECT job.id,job.kind,job.payload_encrypted;
END $$;

CREATE FUNCTION auth_api.prepare_recovery(p_job uuid,p_claim uuid,p_email text,p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE; job auth_private.recovery_outbox%ROWTYPE;
BEGIN
 SELECT * INTO u FROM app.users WHERE email=p_email FOR UPDATE;
 SELECT * INTO job FROM auth_private.recovery_outbox WHERE id=p_job AND claim_id=p_claim AND status='PENDING' AND lease_until>now() AND expires_at>now() FOR UPDATE;
 IF job.id IS NULL THEN RETURN false; END IF;
 IF u.id IS NULL OR u.status<>'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST') OR (job.user_id IS NOT NULL AND job.user_id<>u.id) THEN
  UPDATE auth_private.recovery_outbox SET status='CANCELED',payload_encrypted=NULL,lease_until=NULL,claim_id=NULL WHERE id=p_job; RETURN false;
 END IF;
 IF job.kind='password-changed' THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM auth_private.credentials WHERE user_id=u.id AND updated_at>job.created_at) THEN
  UPDATE auth_private.recovery_outbox SET status='CANCELED',payload_encrypted=NULL,lease_until=NULL,claim_id=NULL WHERE id=p_job; RETURN false;
 END IF;
 IF job.user_id IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM auth_private.password_reset_tokens WHERE user_id=u.id AND job_id=p_job AND token_hash=p_hash AND used_at IS NULL AND expires_at>now()) THEN RETURN true; END IF;
  UPDATE auth_private.recovery_outbox SET status='CANCELED',payload_encrypted=NULL,lease_until=NULL,claim_id=NULL WHERE id=p_job; RETURN false;
 END IF;
 UPDATE auth_private.recovery_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=u.id AND kind='reset-password' AND status='PENDING' AND id<>p_job;
 UPDATE auth_private.recovery_outbox SET user_id=u.id WHERE id=p_job;
 INSERT INTO auth_private.password_reset_tokens(user_id,token_hash,job_id,expires_at) VALUES(u.id,p_hash,p_job,job.expires_at)
 ON CONFLICT(user_id) DO UPDATE SET token_hash=EXCLUDED.token_hash,job_id=EXCLUDED.job_id,expires_at=EXCLUDED.expires_at,used_at=NULL;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'PASSWORD_RECOVERY_ISSUED','user',u.id);
 RETURN true;
END $$;
CREATE FUNCTION auth_api.finish_recovery(p_job uuid,p_claim uuid,p_sent boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 UPDATE auth_private.recovery_outbox SET status=CASE WHEN p_sent THEN 'DELIVERED' WHEN attempts>=5 THEN 'FAILED' ELSE 'PENDING' END,
 payload_encrypted=CASE WHEN p_sent OR attempts>=5 THEN NULL ELSE payload_encrypted END,
 claim_id=NULL,lease_until=NULL,available_at=now()+interval '1 minute'
 WHERE id=p_job AND claim_id=p_claim AND status='PENDING';
END $$;
CREATE FUNCTION auth_api.recovery_target(p_hash text) RETURNS TABLE(email text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.email FROM app.users u JOIN auth_private.password_reset_tokens t ON t.user_id=u.id
 WHERE t.token_hash=p_hash AND t.used_at IS NULL AND t.expires_at>now() AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST');
$$;
CREATE FUNCTION auth_private.invalidate_recovery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid;
BEGIN
 IF TG_TABLE_NAME='users' THEN uid=NEW.id; ELSE uid=NEW.user_id; END IF;
 UPDATE auth_private.password_reset_tokens SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 UPDATE auth_private.recovery_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=uid AND kind='reset-password' AND status='PENDING';
 RETURN NEW;
END $$;
CREATE TRIGGER invalidate_recovery_password AFTER UPDATE OF password_hash ON auth_private.credentials FOR EACH ROW WHEN(OLD.password_hash IS DISTINCT FROM NEW.password_hash) EXECUTE FUNCTION auth_private.invalidate_recovery();
CREATE TRIGGER invalidate_recovery_identity AFTER UPDATE OF status,role ON app.users FOR EACH ROW WHEN(OLD.status IS DISTINCT FROM NEW.status OR OLD.role IS DISTINCT FROM NEW.role) EXECUTE FUNCTION auth_private.invalidate_recovery();
CREATE FUNCTION auth_api.confirm_recovery(p_hash text,p_password_hash text,p_notice uuid,p_encrypted jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid; u app.users%ROWTYPE; t auth_private.password_reset_tokens%ROWTYPE;
BEGIN
 SELECT user_id INTO uid FROM auth_private.password_reset_tokens WHERE token_hash=p_hash;
 IF uid IS NULL THEN RETURN false; END IF;
 SELECT * INTO u FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO t FROM auth_private.password_reset_tokens WHERE user_id=uid FOR UPDATE;
 IF u.id IS NULL OR t.user_id IS NULL OR u.status<>'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST') OR t.token_hash IS DISTINCT FROM p_hash OR t.used_at IS NOT NULL OR t.expires_at<=now() THEN RETURN false; END IF;
 UPDATE auth_private.credentials SET password_hash=p_password_hash,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE user_id=uid;
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 INSERT INTO auth_private.recovery_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,uid,'password-changed',p_encrypted,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'PASSWORD_RECOVERED','user',uid);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION auth_private.invalidate_recovery() FROM PUBLIC;
REVOKE ALL ON FUNCTION auth_api.request_recovery(text,uuid,jsonb),auth_api.claim_recovery(uuid),auth_api.prepare_recovery(uuid,uuid,text,text),auth_api.finish_recovery(uuid,uuid,boolean),auth_api.recovery_target(text),auth_api.confirm_recovery(text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.request_recovery(text,uuid,jsonb),auth_api.claim_recovery(uuid),auth_api.prepare_recovery(uuid,uuid,text,text),auth_api.finish_recovery(uuid,uuid,boolean),auth_api.recovery_target(text),auth_api.confirm_recovery(text,text,uuid,jsonb) TO acolira_app;
