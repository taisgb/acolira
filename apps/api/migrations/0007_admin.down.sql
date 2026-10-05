DROP SCHEMA admin_api CASCADE;
ALTER POLICY sessions_read_self ON app.sessions USING(user_id=app.current_user_id() AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')));
DROP FUNCTION app.admin_authorized();
DROP FUNCTION auth_api.lookup_admin_mfa(text);
DROP FUNCTION auth_api.create_admin_session(uuid,text,uuid,bigint,uuid,text);
CREATE OR REPLACE FUNCTION auth_api.rotate_refresh(p_old_hash text, p_new_hash text)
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


UPDATE app.sessions SET revoked_at=now() WHERE mfa_verified_at IS NOT NULL AND revoked_at IS NULL;
ALTER TABLE app.sessions DROP COLUMN mfa_verified_at;
DROP TABLE auth_private.admin_mfa;
