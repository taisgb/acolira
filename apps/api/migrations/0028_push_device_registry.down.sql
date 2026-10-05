DROP TRIGGER IF EXISTS revoke_push_after_session_revoke ON app.sessions;
DROP FUNCTION IF EXISTS auth_private.revoke_push_on_session_change();
DROP FUNCTION IF EXISTS auth_api.revoke_push_device(uuid);
DROP FUNCTION IF EXISTS auth_api.register_push_device(uuid,uuid,text,text,text,jsonb,text);
DROP TABLE IF EXISTS auth_private.push_devices;
