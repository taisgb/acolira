CREATE TABLE auth_private.push_devices (
  id uuid PRIMARY KEY CHECK (substring(id::text,15,1)='7'),
  user_id uuid NOT NULL REFERENCES app.users(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES app.sessions(id) ON DELETE RESTRICT,
  installation_id uuid NOT NULL UNIQUE CHECK (substring(installation_id::text,15,1)='7'),
  platform text NOT NULL CHECK (platform IN ('IOS','ANDROID')),
  provider text NOT NULL CHECK (provider='EXPO'),
  token_hash text NOT NULL CHECK (token_hash ~ '^[a-f0-9]{64}$'),
  token_encrypted jsonb NOT NULL CHECK (jsonb_typeof(token_encrypted)='object'),
  app_version text NOT NULL CHECK (length(app_version) BETWEEN 1 AND 32),
  registered_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE UNIQUE INDEX push_devices_active_token_unique ON auth_private.push_devices(token_hash) WHERE revoked_at IS NULL;
CREATE INDEX push_devices_user_active_idx ON auth_private.push_devices(user_id,registered_at DESC) WHERE revoked_at IS NULL;
CREATE INDEX push_devices_session_active_idx ON auth_private.push_devices(session_id) WHERE revoked_at IS NULL;
ALTER TABLE auth_private.push_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.push_devices FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.push_devices TO acolira_migrator USING(true) WITH CHECK(true);

CREATE FUNCTION auth_api.register_push_device(
  p_id uuid,p_installation uuid,p_platform text,p_provider text,p_token_hash text,p_token_encrypted jsonb,p_app_version text
) RETURNS TABLE(id uuid,registered_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();sid uuid:=nullif(current_setting('app.session_id',true),'')::uuid;rid uuid;registered timestamptz;
BEGIN
  IF app.current_app_role() NOT IN ('PATIENT','PSYCHOLOGIST') THEN RETURN; END IF;
  PERFORM 1 FROM app.users u JOIN app.sessions s ON s.user_id=u.id
    WHERE u.id=uid AND u.status='ACTIVE' AND u.role=app.current_app_role()
      AND s.id=sid AND s.revoked_at IS NULL AND s.expires_at>now()
    FOR UPDATE OF u,s;
  IF NOT FOUND THEN RETURN; END IF;
  IF p_platform NOT IN ('IOS','ANDROID') OR p_provider<>'EXPO' OR p_token_hash !~ '^[a-f0-9]{64}$'
    OR p_app_version IS NULL OR length(p_app_version) NOT BETWEEN 1 AND 32 THEN RETURN; END IF;
  -- A provider token or installation may move between accounts after logout/login.
  UPDATE auth_private.push_devices SET revoked_at=now(),updated_at=now()
    WHERE revoked_at IS NULL AND (token_hash=p_token_hash OR installation_id=p_installation)
      AND NOT (installation_id=p_installation AND user_id=uid AND session_id=sid);
  INSERT INTO auth_private.push_devices(id,user_id,session_id,installation_id,platform,provider,token_hash,token_encrypted,app_version)
    VALUES(p_id,uid,sid,p_installation,p_platform,p_provider,p_token_hash,p_token_encrypted,p_app_version)
  ON CONFLICT(installation_id) DO UPDATE SET
    user_id=EXCLUDED.user_id,session_id=EXCLUDED.session_id,platform=EXCLUDED.platform,provider=EXCLUDED.provider,
    token_hash=EXCLUDED.token_hash,token_encrypted=EXCLUDED.token_encrypted,app_version=EXCLUDED.app_version,
    registered_at=now(),updated_at=now(),revoked_at=NULL
  RETURNING auth_private.push_devices.id,auth_private.push_devices.registered_at INTO rid,registered;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'PUSH_DEVICE_REGISTERED','push-device',rid);
  RETURN QUERY SELECT rid,registered;
END $$;

CREATE FUNCTION auth_api.revoke_push_device(p_installation uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();sid uuid:=nullif(current_setting('app.session_id',true),'')::uuid;rid uuid;
BEGIN
  IF app.current_app_role() NOT IN ('PATIENT','PSYCHOLOGIST') THEN RETURN false; END IF;
  PERFORM 1 FROM app.users u JOIN app.sessions s ON s.user_id=u.id
    WHERE u.id=uid AND u.status='ACTIVE' AND u.role=app.current_app_role()
      AND s.id=sid AND s.revoked_at IS NULL AND s.expires_at>now();
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE auth_private.push_devices SET revoked_at=now(),updated_at=now()
    WHERE user_id=uid AND installation_id=p_installation AND revoked_at IS NULL RETURNING id INTO rid;
  IF rid IS NULL THEN RETURN false; END IF;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'PUSH_DEVICE_REVOKED','push-device',rid);
  RETURN true;
END $$;

CREATE FUNCTION auth_private.revoke_push_on_session_change() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL THEN
    UPDATE auth_private.push_devices SET revoked_at=COALESCE(revoked_at,NEW.revoked_at),updated_at=now()
      WHERE session_id=NEW.id AND revoked_at IS NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER revoke_push_after_session_revoke AFTER UPDATE OF revoked_at ON app.sessions
  FOR EACH ROW WHEN (OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
  EXECUTE FUNCTION auth_private.revoke_push_on_session_change();

REVOKE ALL ON TABLE auth_private.push_devices FROM PUBLIC,acolira_app;
REVOKE ALL ON FUNCTION auth_api.register_push_device(uuid,uuid,text,text,text,jsonb,text),auth_api.revoke_push_device(uuid),auth_private.revoke_push_on_session_change() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.register_push_device(uuid,uuid,text,text,text,jsonb,text),auth_api.revoke_push_device(uuid) TO acolira_app;
