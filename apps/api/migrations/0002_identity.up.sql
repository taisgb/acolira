CREATE SCHEMA auth_private AUTHORIZATION acolira_migrator;
CREATE SCHEMA auth_api AUTHORIZATION acolira_migrator;
REVOKE ALL ON SCHEMA auth_private, auth_api FROM PUBLIC;
GRANT USAGE ON SCHEMA auth_api TO acolira_app;

CREATE TABLE app.users (
  id uuid PRIMARY KEY CHECK (substring(id::text,15,1) = '7'),
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 254),
  role text NOT NULL CHECK (role IN ('PATIENT','PSYCHOLOGIST','ADMIN')),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','BLOCKED')),
  display_name text NOT NULL CHECK (length(display_name) BETWEEN 1 AND 100),
  email_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_private.credentials (
  user_id uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE RESTRICT,
  password_hash text NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.sessions (
  id uuid PRIMARY KEY CHECK (substring(id::text,15,1) = '7'),
  user_id uuid NOT NULL REFERENCES app.users(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_active_idx ON app.sessions(user_id, expires_at) WHERE revoked_at IS NULL;
CREATE TABLE auth_private.refresh_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  session_id uuid NOT NULL REFERENCES app.sessions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz
);
CREATE INDEX refresh_tokens_session_idx ON auth_private.refresh_tokens(session_id);
CREATE TABLE app.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES app.users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id uuid,
  metadata_safe jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (metadata_safe = '{}'::jsonb),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_actor_created_idx ON app.audit_logs(actor_user_id, created_at DESC);

ALTER TABLE app.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.users FORCE ROW LEVEL SECURITY;
ALTER TABLE app.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE app.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE auth_private.credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE auth_private.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.refresh_tokens FORCE ROW LEVEL SECURITY;
-- Only the migration owner executes narrowly scoped SECURITY DEFINER operations.
-- The runtime has no membership in that role and no access to auth_private tables.
CREATE POLICY identity_owner ON app.users TO acolira_migrator USING (true) WITH CHECK (true);
CREATE POLICY session_owner ON app.sessions TO acolira_migrator USING (true) WITH CHECK (true);
CREATE POLICY audit_owner ON app.audit_logs TO acolira_migrator USING (true) WITH CHECK (true);
CREATE POLICY credentials_owner ON auth_private.credentials TO acolira_migrator USING (true) WITH CHECK (true);
CREATE POLICY refresh_owner ON auth_private.refresh_tokens TO acolira_migrator USING (true) WITH CHECK (true);
CREATE POLICY users_read_self ON app.users FOR SELECT TO acolira_app
  USING (id = app.current_user_id() AND status = 'ACTIVE' AND role = app.current_app_role());
CREATE POLICY users_update_self ON app.users FOR UPDATE TO acolira_app
  USING (id = app.current_user_id() AND status = 'ACTIVE' AND role = app.current_app_role())
  WITH CHECK (id = app.current_user_id() AND status = 'ACTIVE' AND role = app.current_app_role());
CREATE POLICY sessions_read_self ON app.sessions FOR SELECT TO acolira_app
  USING (user_id = app.current_user_id());
GRANT SELECT ON app.users, app.sessions TO acolira_app;
GRANT UPDATE (display_name, updated_at) ON app.users TO acolira_app;
-- No INSERT/UPDATE grants on sessions, no audit grants, no clinical/admin bypass.

CREATE FUNCTION auth_private.invalidate_sessions_on_identity_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  UPDATE app.sessions SET revoked_at=now() WHERE user_id=NEW.id AND revoked_at IS NULL;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
    VALUES(app.current_user_id(),'ACCOUNT_SECURITY_CHANGED','user',NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER invalidate_sessions_after_identity_change AFTER UPDATE OF status,role ON app.users
  FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.role IS DISTINCT FROM NEW.role)
  EXECUTE FUNCTION auth_private.invalidate_sessions_on_identity_change();

CREATE FUNCTION auth_api.register_user(p_id uuid, p_email text, p_role text, p_name text, p_hash text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE new_id uuid;
BEGIN
  IF p_role NOT IN ('PATIENT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'role denied' USING ERRCODE='42501'; END IF;
  INSERT INTO app.users(id,email,role,display_name) VALUES(p_id,p_email,p_role,p_name)
    ON CONFLICT(email) DO NOTHING RETURNING id INTO new_id;
  IF new_id IS NOT NULL THEN
    INSERT INTO auth_private.credentials(user_id,password_hash) VALUES(new_id,p_hash);
    INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(new_id,'USER_REGISTERED','user',new_id);
  END IF;
END $$;

CREATE FUNCTION auth_api.lookup_credentials(p_email text)
RETURNS TABLE(user_id uuid, role text, status text, password_hash text, locked boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT u.id,u.role,u.status,c.password_hash,COALESCE(c.locked_until > now(),false)
  FROM app.users u JOIN auth_private.credentials c ON c.user_id=u.id WHERE u.email=p_email
$$;

CREATE FUNCTION auth_api.login_failure(p_email text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE uid uuid; failures integer;
BEGIN
  SELECT u.id INTO uid FROM app.users u WHERE u.email=p_email FOR UPDATE;
  IF uid IS NULL THEN RETURN; END IF;
  UPDATE auth_private.credentials SET
    failed_attempts=CASE WHEN locked_until <= now() THEN 1 ELSE failed_attempts+1 END,
    locked_until=CASE WHEN (CASE WHEN locked_until <= now() THEN 1 ELSE failed_attempts+1 END) >= 5 THEN now()+interval '15 minutes' ELSE NULL END
    WHERE user_id=uid AND (locked_until IS NULL OR locked_until <= now())
    RETURNING failed_attempts INTO failures;
  IF failures IS NOT NULL THEN
    INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'LOGIN_FAILED','user',uid);
  END IF;
END $$;

CREATE FUNCTION auth_api.create_session(p_user uuid, p_expected_hash text, p_session uuid, p_refresh_hash text, p_expires timestamptz)
RETURNS TABLE(user_id uuid, role text, session_id uuid, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE u app.users%ROWTYPE; c auth_private.credentials%ROWTYPE;
BEGIN
  SELECT * INTO u FROM app.users WHERE id=p_user FOR UPDATE;
  SELECT * INTO c FROM auth_private.credentials WHERE auth_private.credentials.user_id=p_user;
  IF u.id IS NULL OR u.status <> 'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST')
    OR c.password_hash IS DISTINCT FROM p_expected_hash OR c.locked_until > now() THEN RETURN; END IF;
  IF p_expires <= now() OR p_expires > now()+interval '30 days' THEN RAISE EXCEPTION 'invalid expiry'; END IF;
  INSERT INTO app.sessions(id,user_id,expires_at) VALUES(p_session,p_user,p_expires);
  INSERT INTO auth_private.refresh_tokens(token_hash,session_id) VALUES(p_refresh_hash,p_session);
  UPDATE auth_private.credentials SET failed_attempts=0,locked_until=NULL WHERE auth_private.credentials.user_id=p_user;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(p_user,'LOGIN_SUCCEEDED','session',p_session);
  RETURN QUERY SELECT u.id,u.role,p_session,p_expires;
END $$;

CREATE FUNCTION auth_api.rotate_refresh(p_old_hash text, p_new_hash text)
RETURNS TABLE(outcome text, user_id uuid, role text, session_id uuid, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE uid uuid; sid uuid; u app.users%ROWTYPE; s app.sessions%ROWTYPE; t auth_private.refresh_tokens%ROWTYPE;
BEGIN
  SELECT ss.user_id,ss.id INTO uid,sid FROM auth_private.refresh_tokens rt JOIN app.sessions ss ON ss.id=rt.session_id WHERE rt.token_hash=p_old_hash;
  IF uid IS NULL THEN RETURN; END IF;
  -- A single lock order across login, rotation, password change and logout-all.
  SELECT * INTO u FROM app.users WHERE id=uid FOR UPDATE;
  SELECT * INTO s FROM app.sessions WHERE id=sid FOR UPDATE;
  SELECT * INTO t FROM auth_private.refresh_tokens WHERE token_hash=p_old_hash FOR UPDATE;
  IF u.status <> 'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST') OR s.revoked_at IS NOT NULL OR s.expires_at <= now() THEN RETURN; END IF;
  IF t.used_at IS NOT NULL THEN
    UPDATE app.sessions SET revoked_at=now() WHERE id=sid;
    INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'REFRESH_REUSE_DETECTED','session',sid);
    -- Return an outcome, not an exception: family revocation must COMMIT.
    RETURN QUERY SELECT 'REUSED'::text,uid,u.role,sid,s.expires_at;
    RETURN;
  END IF;
  UPDATE auth_private.refresh_tokens SET used_at=now() WHERE token_hash=p_old_hash;
  INSERT INTO auth_private.refresh_tokens(token_hash,session_id) VALUES(p_new_hash,sid);
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'SESSION_REFRESHED','session',sid);
  RETURN QUERY SELECT 'ROTATED'::text,uid,u.role,sid,s.expires_at;
END $$;

CREATE FUNCTION auth_api.revoke_sessions(p_session uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE uid uuid := app.current_user_id(); n integer;
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid AND status='ACTIVE' AND role=app.current_app_role() FOR UPDATE;
  IF NOT FOUND THEN RETURN 0; END IF;
  UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL AND (p_session IS NULL OR id=p_session);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n > 0 THEN
    INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
      VALUES(uid,CASE WHEN p_session IS NULL THEN 'ALL_SESSIONS_REVOKED' ELSE 'SESSION_REVOKED' END,'session',p_session);
  END IF;
  RETURN n;
END $$;

CREATE FUNCTION auth_api.change_password(p_expected_hash text, p_new_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE uid uuid := app.current_user_id();
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid AND status='ACTIVE' AND role=app.current_app_role() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE auth_private.credentials SET password_hash=p_new_hash,failed_attempts=0,locked_until=NULL,updated_at=now()
    WHERE user_id=uid AND password_hash=p_expected_hash;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'PASSWORD_CHANGED','user',uid);
  RETURN true;
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA auth_api FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.register_user(uuid,text,text,text,text),
  auth_api.lookup_credentials(text), auth_api.login_failure(text),
  auth_api.create_session(uuid,text,uuid,text,timestamptz), auth_api.rotate_refresh(text,text),
  auth_api.revoke_sessions(uuid), auth_api.change_password(text,text) TO acolira_app;
