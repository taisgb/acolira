-- Reuse the private recovery queue; isolate administrator tokens from other profiles.
ALTER TABLE auth_private.recovery_outbox ADD COLUMN recovery_scope text NOT NULL DEFAULT 'GENERAL' CHECK(recovery_scope IN ('GENERAL','ADMIN'));
CREATE FUNCTION auth_api.request_admin_recovery(p_email_hash text,p_job uuid,p_encrypted jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE bucket auth_private.recovery_requests%ROWTYPE; inserted text;
BEGIN
 INSERT INTO auth_private.recovery_requests(email_hash) VALUES(p_email_hash) ON CONFLICT DO NOTHING RETURNING email_hash INTO inserted;
 SELECT * INTO bucket FROM auth_private.recovery_requests WHERE email_hash=p_email_hash FOR UPDATE;
 IF inserted IS NULL THEN
  IF bucket.last_requested_at>now()-interval '1 minute' OR (bucket.window_started_at>now()-interval '1 hour' AND bucket.attempts>=3) THEN RETURN; END IF;
  UPDATE auth_private.recovery_requests SET attempts=CASE WHEN window_started_at<=now()-interval '1 hour' THEN 1 ELSE attempts+1 END,
   window_started_at=CASE WHEN window_started_at<=now()-interval '1 hour' THEN now() ELSE window_started_at END,last_requested_at=now() WHERE email_hash=p_email_hash;
 END IF;
 INSERT INTO auth_private.recovery_outbox(id,kind,payload_encrypted,expires_at,recovery_scope) VALUES(p_job,'reset-password',p_encrypted,now()+interval '30 minutes','ADMIN');
END $$;
CREATE OR REPLACE FUNCTION auth_api.prepare_recovery(p_job uuid,p_claim uuid,p_email text,p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE; job auth_private.recovery_outbox%ROWTYPE;
BEGIN
 SELECT * INTO u FROM app.users WHERE email=p_email FOR UPDATE;
 SELECT * INTO job FROM auth_private.recovery_outbox WHERE id=p_job AND claim_id=p_claim AND status='PENDING' AND lease_until>now() AND expires_at>now() FOR UPDATE;
 IF job.id IS NULL THEN RETURN false; END IF;
 IF u.id IS NULL OR u.status<>'ACTIVE' OR NOT ((job.recovery_scope='ADMIN' AND u.role='ADMIN') OR (job.recovery_scope='GENERAL' AND u.role IN ('PATIENT','PSYCHOLOGIST'))) OR (job.user_id IS NOT NULL AND job.user_id<>u.id) THEN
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
CREATE FUNCTION auth_private.scoped_recovery_target(p_hash text,p_scope text) RETURNS TABLE(email text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.email FROM app.users u JOIN auth_private.password_reset_tokens t ON t.user_id=u.id
 WHERE t.token_hash=p_hash AND t.used_at IS NULL AND t.expires_at>now() AND u.status='ACTIVE' AND ((p_scope='ADMIN' AND u.role='ADMIN') OR (p_scope='GENERAL' AND u.role IN ('PATIENT','PSYCHOLOGIST'))) AND EXISTS(SELECT 1 FROM auth_private.recovery_outbox o WHERE o.id=t.job_id AND o.recovery_scope=p_scope);
$$;
CREATE FUNCTION auth_private.confirm_scoped_recovery(p_hash text,p_password_hash text,p_notice uuid,p_encrypted jsonb,p_scope text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid; u app.users%ROWTYPE; t auth_private.password_reset_tokens%ROWTYPE;
BEGIN
 SELECT user_id INTO uid FROM auth_private.password_reset_tokens WHERE token_hash=p_hash;
 IF uid IS NULL THEN RETURN false; END IF;
 SELECT * INTO u FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO t FROM auth_private.password_reset_tokens WHERE user_id=uid FOR UPDATE;
 IF u.id IS NULL OR t.user_id IS NULL OR u.status<>'ACTIVE' OR NOT ((p_scope='ADMIN' AND u.role='ADMIN') OR (p_scope='GENERAL' AND u.role IN ('PATIENT','PSYCHOLOGIST'))) OR t.token_hash IS DISTINCT FROM p_hash OR t.used_at IS NOT NULL OR t.expires_at<=now() OR NOT EXISTS(SELECT 1 FROM auth_private.recovery_outbox o WHERE o.id=t.job_id AND o.recovery_scope=p_scope) THEN RETURN false; END IF;
 UPDATE auth_private.password_reset_tokens SET used_at=now() WHERE user_id=uid AND token_hash=p_hash AND used_at IS NULL;
 UPDATE auth_private.credentials SET password_hash=p_password_hash,failed_attempts=0,locked_until=NULL,updated_at=now() WHERE user_id=uid;
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 INSERT INTO auth_private.recovery_outbox(id,user_id,kind,payload_encrypted,expires_at,recovery_scope) VALUES(p_notice,uid,'password-changed',p_encrypted,now()+interval '1 day',p_scope);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'PASSWORD_RECOVERED','user',uid);
 RETURN true;
END $$;
CREATE OR REPLACE FUNCTION auth_api.recovery_target(p_hash text) RETURNS TABLE(email text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT * FROM auth_private.scoped_recovery_target(p_hash,'GENERAL'); $$;
CREATE OR REPLACE FUNCTION auth_api.confirm_recovery(p_hash text,p_password_hash text,p_notice uuid,p_encrypted jsonb) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT auth_private.confirm_scoped_recovery(p_hash,p_password_hash,p_notice,p_encrypted,'GENERAL'); $$;
CREATE OR REPLACE FUNCTION auth_api.admin_recovery_target(p_hash text) RETURNS TABLE(email text) LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT * FROM auth_private.scoped_recovery_target(p_hash,'ADMIN'); $$;
CREATE OR REPLACE FUNCTION auth_api.confirm_admin_recovery(p_hash text,p_password_hash text,p_notice uuid,p_encrypted jsonb) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$ SELECT auth_private.confirm_scoped_recovery(p_hash,p_password_hash,p_notice,p_encrypted,'ADMIN'); $$;
REVOKE ALL ON FUNCTION auth_private.scoped_recovery_target(text,text),auth_private.confirm_scoped_recovery(text,text,uuid,jsonb,text) FROM PUBLIC,acolira_app;
REVOKE ALL ON FUNCTION auth_api.request_admin_recovery(text,uuid,jsonb),auth_api.admin_recovery_target(text),auth_api.confirm_admin_recovery(text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.request_admin_recovery(text,uuid,jsonb),auth_api.admin_recovery_target(text),auth_api.confirm_admin_recovery(text,text,uuid,jsonb) TO acolira_app;
