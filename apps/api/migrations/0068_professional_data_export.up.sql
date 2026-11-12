-- Direito de acesso (LGPD): exportação dos próprios dados também para a psicóloga, sem dados de pacientes.
-- Todas as funções abaixo: SECURITY DEFINER, search_path=pg_catalog, sem parâmetro de usuário
-- (o titular é sempre app.current_user_id()), sem EXECUTE para PUBLIC.

-- A auditoria da exportação passa a aceitar PSYCHOLOGIST (continua negando ADMIN e conta inativa).
CREATE OR REPLACE FUNCTION auth_api.audit_data_export(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')) OR NOT auth_api.account_guard(p_hash) THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PERSONAL_DATA_EXPORTED','user',app.current_user_id());RETURN true;
END $$;

-- Metadados da foto de perfil do próprio titular (nunca os bytes).
CREATE FUNCTION care_api.export_own_photo_metadata()
RETURNS TABLE(version bigint,size_bytes integer,updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.version,octet_length(p.image_bytes),p.updated_at FROM care_private.patient_photos p
 WHERE p.patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')
 UNION ALL
 SELECT p.version,octet_length(p.image_bytes),p.updated_at FROM care_private.professional_photos p
 WHERE p.professional_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;

-- Dispositivos de push da própria psicóloga: somente metadados (sem token, hash do token, sessão ou instalação).
CREATE FUNCTION auth_api.export_own_push_devices()
RETURNS TABLE(id uuid,platform text,provider text,app_version text,registered_at timestamptz,updated_at timestamptz,revoked_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT d.id,d.platform,d.provider,d.app_version,d.registered_at,d.updated_at,d.revoked_at
 FROM auth_private.push_devices d
 WHERE d.user_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
 ORDER BY d.registered_at,d.id
$$;

-- Eventos de conta da própria psicóloga. Lista fechada de ações que nunca referenciam paciente;
-- sem resource_id nem metadata_safe. Limitado aos 1000 mais recentes.
CREATE FUNCTION auth_api.export_own_account_events()
RETURNS TABLE(action text,resource_type text,created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT e.action,e.resource_type,e.created_at FROM (
  SELECT a.action,a.resource_type,a.created_at,a.id FROM app.audit_logs a
  WHERE a.actor_user_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
    AND a.action IN ('USER_REGISTERED','EMAIL_VERIFIED','EMAIL_CHANGE_REQUESTED','EMAIL_CHANGED','PASSWORD_CHANGED','PASSWORD_RECOVERED',
      'LOGIN_SUCCEEDED','LOGIN_FAILED','PERSONAL_DATA_EXPORTED','PLAN_CHANGE_REQUESTED','SUBSCRIPTION_CANCELED',
      'PROFESSIONAL_SPACE_CHANGED','PROFESSIONAL_SPACE_LOGO_CHANGED','PROFESSIONAL_SPACE_LOGO_CLEARED',
      'PROFESSIONAL_SLUG_CHANGED','PROFESSIONAL_SLUG_CLEARED','PUSH_DEVICE_REGISTERED','PUSH_DEVICE_REVOKED')
  ORDER BY a.created_at DESC,a.id DESC LIMIT 1000) e
 ORDER BY e.created_at,e.id
$$;

REVOKE ALL ON FUNCTION care_api.export_own_photo_metadata(),auth_api.export_own_push_devices(),auth_api.export_own_account_events() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.export_own_photo_metadata(),auth_api.export_own_push_devices(),auth_api.export_own_account_events() TO acolira_app;
