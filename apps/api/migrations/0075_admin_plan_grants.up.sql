-- 0075: gestao administrativa de planos e limites (concessoes com prazo, limite individual, permissao PLAN_GRANTS).
-- A concessao e independente da assinatura comercial: nunca escreve em app.subscriptions, app.billing_events nem
-- billing_private.checkouts. O acesso efetivo = assinatura valida OU concessao vigente (avaliada a cada leitura, sem job).
-- Tabelas novas: RLS forcado, sem acesso do runtime; acesso apenas por funcoes SECURITY DEFINER (admin_api.*).
-- Consumidores trocados (mesma assinatura): app.psychologist_has_access, billing_api.has_feature, billing_api.entitlements,
-- billing_private.patient_limit, billing_api.public_professional_space/_logo, app.tool_professional_access.
-- billing_private.valid_subscription NAO muda. A migration nao concede PLAN_GRANTS a ninguem (somente via script do operador).

-- 1. Permissoes administrativas (escrita apenas pelo papel de migracao, via auth_private.set_admin_permission).
CREATE TABLE auth_private.admin_permissions(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL REFERENCES app.users(id),
 permission text NOT NULL CHECK(permission IN ('PLAN_GRANTS')),
 granted_at timestamptz NOT NULL DEFAULT now(),
 granted_by_role text NOT NULL CHECK(granted_by_role='acolira_migrator'),
 reference text CHECK(reference IS NULL OR reference ~ '^[A-Za-z0-9][A-Za-z0-9 _.#/:-]{2,79}$'),
 revoked_at timestamptz,
 revoked_by_role text CHECK(revoked_by_role IS NULL OR revoked_by_role='acolira_migrator'),
 CHECK((revoked_at IS NULL AND revoked_by_role IS NULL) OR (revoked_at IS NOT NULL AND revoked_by_role IS NOT NULL AND revoked_at>=granted_at))
);
CREATE UNIQUE INDEX admin_permissions_active_idx ON auth_private.admin_permissions(user_id,permission) WHERE revoked_at IS NULL;
ALTER TABLE auth_private.admin_permissions ENABLE ROW LEVEL SECURITY;ALTER TABLE auth_private.admin_permissions FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.admin_permissions TO acolira_migrator USING(true) WITH CHECK(true);

-- 2. Concessoes de plano (historico imutavel por convencao: so a revogacao altera a linha).
CREATE TABLE billing_private.plan_grants(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
 plan_id uuid NOT NULL REFERENCES app.plans(id),
 starts_at timestamptz NOT NULL,
 ends_at timestamptz NOT NULL,
 created_by uuid NOT NULL REFERENCES app.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 reason_code text NOT NULL CHECK(reason_code IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')),
 justification text NOT NULL CHECK(length(justification) BETWEEN 10 AND 300 AND justification=btrim(justification)),
 revoked_at timestamptz,
 revoked_by uuid REFERENCES app.users(id),
 revoke_reason_code text CHECK(revoke_reason_code IS NULL OR revoke_reason_code IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')),
 revoke_justification text CHECK(revoke_justification IS NULL OR (length(revoke_justification) BETWEEN 10 AND 300 AND revoke_justification=btrim(revoke_justification))),
 CHECK(ends_at>starts_at),
 CHECK(ends_at<=starts_at+interval '2160 hours'),
 CHECK((revoked_at IS NULL AND revoked_by IS NULL AND revoke_reason_code IS NULL AND revoke_justification IS NULL)
    OR (revoked_at IS NOT NULL AND revoked_by IS NOT NULL AND revoke_reason_code IS NOT NULL AND revoke_justification IS NOT NULL))
);
CREATE INDEX plan_grants_psychologist_idx ON billing_private.plan_grants(psychologist_id,ends_at DESC);
ALTER TABLE billing_private.plan_grants ENABLE ROW LEVEL SECURITY;ALTER TABLE billing_private.plan_grants FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON billing_private.plan_grants TO acolira_migrator USING(true) WITH CHECK(true);

-- 3. Limite individual de pacientes (historico; ativo enquanto cleared_at IS NULL; no maximo um ativo por psicologa).
CREATE TABLE billing_private.patient_limit_overrides(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
 limit_value integer NOT NULL CHECK(limit_value BETWEEN 1 AND 1000),
 created_by uuid NOT NULL REFERENCES app.users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 reason_code text NOT NULL CHECK(reason_code IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')),
 justification text NOT NULL CHECK(length(justification) BETWEEN 10 AND 300 AND justification=btrim(justification)),
 cleared_at timestamptz,
 cleared_by uuid REFERENCES app.users(id),
 clear_kind text CHECK(clear_kind IS NULL OR clear_kind IN ('REPLACED','REMOVED')),
 clear_reason_code text CHECK(clear_reason_code IS NULL OR clear_reason_code IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')),
 clear_justification text CHECK(clear_justification IS NULL OR (length(clear_justification) BETWEEN 10 AND 300 AND clear_justification=btrim(clear_justification))),
 CHECK((cleared_at IS NULL AND cleared_by IS NULL AND clear_kind IS NULL AND clear_reason_code IS NULL AND clear_justification IS NULL)
    OR (cleared_at IS NOT NULL AND cleared_by IS NOT NULL AND clear_kind IS NOT NULL AND clear_reason_code IS NOT NULL AND clear_justification IS NOT NULL))
);
CREATE UNIQUE INDEX patient_limit_overrides_active_idx ON billing_private.patient_limit_overrides(psychologist_id) WHERE cleared_at IS NULL;
ALTER TABLE billing_private.patient_limit_overrides ENABLE ROW LEVEL SECURITY;ALTER TABLE billing_private.patient_limit_overrides FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON billing_private.patient_limit_overrides TO acolira_migrator USING(true) WITH CHECK(true);

-- 4. Auditoria: o CHECK de metadados seguros parte da definicao vigente (0064) e inclui as acoes novas.
-- Metadados novos: somente ids, datas, plano, limite e codigos predefinidos. A justificativa (texto livre) fica na tabela
-- da concessao/limite, nunca no log.
ALTER TABLE app.audit_logs DROP CONSTRAINT audit_logs_metadata_safe_check;
ALTER TABLE app.audit_logs ADD CONSTRAINT audit_logs_metadata_safe_check CHECK (
 metadata_safe='{}'::jsonb OR (
 resource_type='tool' AND action IN ('therapeutic_tool_assigned','assignment_cancelled','self_guided_tool_started','self_guided_tool_completed','therapeutic_tool_started','therapeutic_tool_resumed','therapeutic_tool_completed','therapeutic_tool_reused')
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['tool_code','tool_version','timestamp']
 AND (metadata_safe-ARRAY['tool_code','tool_version','timestamp'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'tool_code')='string'
 AND (metadata_safe->>'tool_code') ~ '^(SG|TCC|ACT|DBT|GES|TE)-[0-9]{3}$'
 AND jsonb_typeof(metadata_safe->'tool_version')='string'
 AND (metadata_safe->>'tool_version') ~ '^[0-9]+\.[0-9]+$'
 AND jsonb_typeof(metadata_safe->'timestamp')='string'
 AND length(metadata_safe->>'timestamp')<=40
 ) OR (
 resource_type='product_feedback' AND action='ADMIN_FEEDBACK_REVEALED'
 AND jsonb_typeof(metadata_safe)='object'
 AND (
 (
 -- formato legado (0063): registros já gravados permanecem válidos
 metadata_safe ? 'reason'
 AND (metadata_safe-ARRAY['reason'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reason')='string'
 AND length(metadata_safe->>'reason') BETWEEN 10 AND 200
 ) OR (
 metadata_safe ? 'reasonCode'
 AND (metadata_safe-ARRAY['reasonCode','justification'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('AUTHOR_SUPPORT','BUG_INVESTIGATION','SECURITY_OR_ABUSE','DATA_SUBJECT_REQUEST','OTHER')
 AND (NOT (metadata_safe ? 'justification') OR (
 jsonb_typeof(metadata_safe->'justification')='string'
 AND length(metadata_safe->>'justification') BETWEEN 10 AND 200))
 AND ((metadata_safe->>'reasonCode')<>'OTHER' OR metadata_safe ? 'justification')
 )
 )
 ) OR (
 resource_type='plan_grant' AND action='ADMIN_PLAN_GRANT_CREATED'
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['psychologistId','planCode','startsAt','endsAt','reasonCode']
 AND (metadata_safe-ARRAY['psychologistId','planCode','startsAt','endsAt','reasonCode'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'psychologistId')='string'
 AND (metadata_safe->>'psychologistId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 AND jsonb_typeof(metadata_safe->'planCode')='string'
 AND (metadata_safe->>'planCode') ~ '^[A-Z][A-Z0-9_]{1,39}$'
 AND jsonb_typeof(metadata_safe->'startsAt')='string' AND length(metadata_safe->>'startsAt')<=40
 AND jsonb_typeof(metadata_safe->'endsAt')='string' AND length(metadata_safe->>'endsAt')<=40
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')
 ) OR (
 resource_type='plan_grant' AND action='ADMIN_PLAN_GRANT_REVOKED'
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['psychologistId','planCode','reasonCode']
 AND (metadata_safe-ARRAY['psychologistId','planCode','reasonCode'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'psychologistId')='string'
 AND (metadata_safe->>'psychologistId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 AND jsonb_typeof(metadata_safe->'planCode')='string'
 AND (metadata_safe->>'planCode') ~ '^[A-Z][A-Z0-9_]{1,39}$'
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')
 ) OR (
 resource_type='patient_limit' AND action='ADMIN_PATIENT_LIMIT_SET'
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['limit','reasonCode']
 AND (metadata_safe-ARRAY['limit','reasonCode'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'limit')='number'
 AND (metadata_safe->>'limit') ~ '^([1-9][0-9]{0,2}|1000)$'
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')
 ) OR (
 resource_type='patient_limit' AND action='ADMIN_PATIENT_LIMIT_CLEARED'
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['reasonCode']
 AND (metadata_safe-ARRAY['reasonCode'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER')
 ) OR (
 resource_type='admin_permission' AND action IN ('ADMIN_PERMISSION_GRANTED','ADMIN_PERMISSION_REVOKED')
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['permission']
 AND (metadata_safe-ARRAY['permission'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'permission')='string'
 AND (metadata_safe->>'permission') IN ('PLAN_GRANTS')
 ));

-- 5. Funcoes privadas (nao executaveis pelo runtime; chamadas apenas por funcoes SECURITY DEFINER do mesmo dono).
-- Justificativa segura: 10-300 caracteres, sem caracteres de controle, e-mail, numero longo (telefone/documento) nem CPF.
CREATE FUNCTION billing_private.safe_justification(p_text text) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p_text IS NOT NULL AND p_text=btrim(p_text) AND length(p_text) BETWEEN 10 AND 300
  AND p_text !~ '[[:cntrl:]]' AND position('@' IN p_text)=0 AND p_text !~ '[0-9]{8,}'
  AND p_text !~ '[0-9]{3}[.]?[0-9]{3}[.]?[0-9]{3}-?[0-9]{2}'
$$;
-- Concessao vigente agora: nao revogada, inicio <= now() < fim. Vencimento avaliado a cada leitura.
CREATE FUNCTION billing_private.active_grant(p_id uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT g.id FROM billing_private.plan_grants g WHERE g.psychologist_id=p_id AND g.revoked_at IS NULL AND g.starts_at<=now() AND now()<g.ends_at
 ORDER BY g.ends_at DESC,g.id LIMIT 1
$$;
CREATE FUNCTION billing_private.effective_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT billing_private.valid_subscription(p_id) OR billing_private.active_grant(p_id) IS NOT NULL
$$;
-- Capacidade incluida na concessao vigente (independente da assinatura).
CREATE FUNCTION billing_private.grant_feature(p_id uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM billing_private.plan_grants g JOIN app.plan_features f ON f.plan_id=g.plan_id AND f.feature=p_feature AND f.enabled WHERE g.id=billing_private.active_grant(p_id))
$$;
-- Capacidade no plano da assinatura valida OU no plano da concessao vigente.
CREATE FUNCTION billing_private.effective_feature(p_id uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plan_features f ON f.plan_id=s.plan_id AND f.feature=p_feature AND f.enabled
   WHERE s.psychologist_id=p_id AND billing_private.valid_subscription(p_id))
  OR billing_private.grant_feature(p_id,p_feature)
$$;
-- Limite da assinatura (regra da 0005: TRIALING usa o limite do perfil), sem considerar validade.
CREATE FUNCTION billing_private.subscription_patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN s.status='TRIALING' THEN pp.patient_limit ELSE p.patient_limit END
 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id JOIN app.psychologist_profiles pp ON pp.user_id=s.psychologist_id
 WHERE s.psychologist_id=p_id
$$;
-- Limite padrao (sem limite individual): o maior entre o da assinatura valida e o do plano da concessao vigente;
-- sem nenhum dos dois, mantem o valor legado da assinatura (os chamadores ja exigem acesso antes).
CREATE FUNCTION billing_private.base_patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE(
  (SELECT max(v) FROM (VALUES
    (CASE WHEN billing_private.valid_subscription(p_id) THEN billing_private.subscription_patient_limit(p_id) END),
    ((SELECT pl.patient_limit FROM billing_private.plan_grants g JOIN app.plans pl ON pl.id=g.plan_id WHERE g.id=billing_private.active_grant(p_id)))) x(v)),
  billing_private.subscription_patient_limit(p_id))
$$;
CREATE FUNCTION billing_private.effective_patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE((SELECT o.limit_value FROM billing_private.patient_limit_overrides o WHERE o.psychologist_id=p_id AND o.cleared_at IS NULL),
  billing_private.base_patient_limit(p_id))
$$;
-- Visoes jsonb (sem dado clinico) usadas pela leitura administrativa.
CREATE FUNCTION billing_private.grant_view(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',g.id,'planCode',pl.code,'planName',pl.name,'startsAt',g.starts_at,'endsAt',g.ends_at,'createdAt',g.created_at,'createdBy',g.created_by,
  'reasonCode',g.reason_code,'justification',g.justification,
  'status',CASE WHEN g.revoked_at IS NOT NULL THEN 'REVOKED' WHEN g.ends_at<=now() THEN 'EXPIRED' WHEN g.starts_at>now() THEN 'SCHEDULED' ELSE 'ACTIVE' END,
  'revokedAt',g.revoked_at,'revokedBy',g.revoked_by,'revokeReasonCode',g.revoke_reason_code,'revokeJustification',g.revoke_justification)
 FROM billing_private.plan_grants g JOIN app.plans pl ON pl.id=g.plan_id WHERE g.id=p_id
$$;
CREATE FUNCTION billing_private.limit_view(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('id',o.id,'limit',o.limit_value,'createdAt',o.created_at,'createdBy',o.created_by,'reasonCode',o.reason_code,'justification',o.justification,
  'active',o.cleared_at IS NULL,'clearedAt',o.cleared_at,'clearedBy',o.cleared_by,'clearKind',o.clear_kind,'clearReasonCode',o.clear_reason_code,'clearJustification',o.clear_justification)
 FROM billing_private.patient_limit_overrides o WHERE o.id=p_id
$$;
REVOKE ALL ON FUNCTION billing_private.safe_justification(text),billing_private.active_grant(uuid),billing_private.effective_access(uuid),billing_private.grant_feature(uuid,text),
 billing_private.effective_feature(uuid,text),billing_private.subscription_patient_limit(uuid),billing_private.base_patient_limit(uuid),billing_private.effective_patient_limit(uuid),
 billing_private.grant_view(uuid),billing_private.limit_view(uuid) FROM PUBLIC;

-- Permissao administrativa vigente (uso interno das funcoes admin_api).
CREATE FUNCTION auth_private.admin_permission_active(p_user uuid,p_permission text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM auth_private.admin_permissions p JOIN app.users u ON u.id=p.user_id AND u.role='ADMIN' AND u.status='ACTIVE'
  WHERE p.user_id=p_user AND p.permission=p_permission AND p.revoked_at IS NULL)
$$;
-- Escrita exclusiva do papel de migracao (script admin:grant-permission). Alvo: ADMIN ativo com MFA confirmado.
-- Retorna {userId,changed}; falhas viram excecoes genericas. Auditoria sem ator (como admin:provision).
CREATE FUNCTION auth_private.set_admin_permission(p_email text,p_permission text,p_enabled boolean,p_reference text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid; changed boolean:=false;
BEGIN
 IF session_user<>'acolira_migrator' THEN RAISE EXCEPTION 'migration role required' USING ERRCODE='42501'; END IF;
 IF p_permission IS NULL OR p_permission NOT IN ('PLAN_GRANTS') OR p_enabled IS NULL OR p_email IS NULL THEN RAISE EXCEPTION 'invalid permission request' USING ERRCODE='22023'; END IF;
 IF p_reference IS NOT NULL AND p_reference !~ '^[A-Za-z0-9][A-Za-z0-9 _.#/:-]{2,79}$' THEN RAISE EXCEPTION 'invalid reference' USING ERRCODE='22023'; END IF;
 SELECT u.id INTO uid FROM app.users u WHERE u.email=lower(btrim(p_email)) AND u.role='ADMIN' AND u.status='ACTIVE' FOR UPDATE;
 IF uid IS NULL THEN RAISE EXCEPTION 'active administrator required' USING ERRCODE='42501'; END IF;
 IF p_enabled THEN
  IF NOT EXISTS(SELECT 1 FROM auth_private.admin_mfa m WHERE m.user_id=uid AND m.confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'administrator MFA required' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM auth_private.admin_permissions WHERE user_id=uid AND permission=p_permission AND revoked_at IS NULL) THEN
   INSERT INTO auth_private.admin_permissions(user_id,permission,granted_by_role,reference) VALUES(uid,p_permission,session_user,p_reference);
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(NULL,'ADMIN_PERMISSION_GRANTED','admin_permission',uid,jsonb_build_object('permission',p_permission));
   changed:=true;
  END IF;
 ELSE
  UPDATE auth_private.admin_permissions SET revoked_at=now(),revoked_by_role=session_user WHERE user_id=uid AND permission=p_permission AND revoked_at IS NULL;
  IF FOUND THEN
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(NULL,'ADMIN_PERMISSION_REVOKED','admin_permission',uid,jsonb_build_object('permission',p_permission));
   changed:=true;
  END IF;
 END IF;
 RETURN jsonb_build_object('userId',uid,'changed',changed);
END $$;
REVOKE ALL ON FUNCTION auth_private.admin_permission_active(uuid,text),auth_private.set_admin_permission(text,text,boolean,text) FROM PUBLIC;

-- 6. Consumidores (mesma assinatura): acesso e capacidades efetivos.
CREATE OR REPLACE FUNCTION app.psychologist_has_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.users u
   WHERE u.id=p_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
   AND billing_private.effective_access(p_id) AND billing_private.effective_feature(p_id,'EMOTIONAL_HISTORY'))
$$;
CREATE OR REPLACE FUNCTION billing_api.has_feature(p_id uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app.psychologist_has_access(p_id) AND billing_private.effective_feature(p_id,p_feature)
 AND (p_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') OR app.is_active_actor('PATIENT') AND EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=p_id AND r.patient_id=app.current_user_id() AND r.status='ACTIVE'))
$$;
-- Chaves: capacidades listadas no plano da assinatura e/ou no da concessao vigente; valores via has_feature.
CREATE OR REPLACE FUNCTION billing_api.entitlements() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE(jsonb_object_agg(f.feature,billing_api.has_feature(app.current_user_id(),f.feature)),'{}') || jsonb_build_object('PATIENT_LIMIT',CASE WHEN app.psychologist_has_access(app.current_user_id()) THEN billing_private.patient_limit(app.current_user_id()) ELSE 0 END)
 FROM (SELECT DISTINCT pf.feature FROM app.plan_features pf WHERE app.is_active_actor('PSYCHOLOGIST') AND pf.plan_id IN (
   SELECT s.plan_id FROM app.subscriptions s WHERE s.psychologist_id=app.current_user_id()
   UNION ALL SELECT g.plan_id FROM billing_private.plan_grants g WHERE g.id=billing_private.active_grant(app.current_user_id()))) f
$$;
CREATE OR REPLACE FUNCTION billing_private.patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT billing_private.effective_patient_limit(p_id)
$$;
CREATE OR REPLACE FUNCTION billing_api.public_professional_space(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'welcomeMessage',p.welcome_message,
   'publicBio',CASE WHEN p.show_bio THEN p.public_bio ELSE NULL END,
   'registration',CASE WHEN p.show_crp THEN p.professional_registration ELSE NULL END,
   'accentTheme',p.accent_theme,
   'accentHex',CASE WHEN billing_api.has_feature(p.user_id,'CUSTOM_SPACE_COLOR') THEN p.accent_hex ELSE NULL END,
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'slug',s.slug,
   'siteUrl',p.site_url,
   'schedulingUrl',p.scheduling_url,
   'whatsappUrl',p.whatsapp_url,
   'instagramUrl',p.instagram_url
 )
 FROM app.professional_slugs s
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id AND p.space_enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.effective_feature(s.psychologist_id,'PROFESSIONAL_SPACE')
 LIMIT 1
$$;
CREATE OR REPLACE FUNCTION billing_api.public_professional_logo(p_slug text) RETURNS TABLE(content_type text,body bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.logo_content_type,p.logo_bytes
 FROM app.professional_slugs s
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id AND p.space_enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.effective_feature(s.psychologist_id,'PROFESSIONAL_SPACE')
   AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL
 LIMIT 1
$$;
-- Biblioteca: (capacidade efetiva E linha ativa em tool_beta_access, como antes) OU concessao vigente com a capacidade.
-- A concessao nunca grava em tool_beta_access; has_feature mantem as regras de quem pode consultar.
CREATE OR REPLACE FUNCTION app.tool_professional_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT billing_api.has_feature(p_id,'THERAPEUTIC_LIBRARY')
  AND (EXISTS(SELECT 1 FROM app.tool_beta_access WHERE psychologist_id=p_id AND enabled) OR billing_private.grant_feature(p_id,'THERAPEUTIC_LIBRARY'))
$$;

-- 7. API administrativa. Toda escrita exige ADMIN com MFA vivo (require_admin) E permissao PLAN_GRANTS vigente.
-- A leitura exige apenas ADMIN com MFA. Nenhuma funcao grava em app.subscriptions, app.billing_events ou billing_private.checkouts.
CREATE FUNCTION admin_api.require_plan_grants() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF NOT auth_private.admin_permission_active(app.current_user_id(),'PLAN_GRANTS') THEN RAISE EXCEPTION 'plan grants permission required' USING ERRCODE='42501'; END IF;
END $$;
CREATE FUNCTION admin_api.has_plan_grants() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 RETURN auth_private.admin_permission_active(app.current_user_id(),'PLAN_GRANTS');
END $$;

-- Leitura "Acesso e plano": assinatura comercial e pagamento real (app.subscriptions/billing_events intactos), programa,
-- teste, concessao, limites e historico. NULL se a conta nao for PSYCHOLOGIST.
CREATE FUNCTION admin_api.plan_access(p_user uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE; s app.subscriptions%ROWTYPE; sp app.plans%ROWTYPE; pr app.psychologist_profiles%ROWTYPE; cur uuid; nxt uuid; ovr uuid;
 grants jsonb; limits jsonb; features jsonb; subscription jsonb; payment jsonb; program text; beta boolean;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT * INTO u FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST';
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=p_user;
 SELECT * INTO sp FROM app.plans WHERE id=s.plan_id;
 SELECT * INTO pr FROM app.psychologist_profiles WHERE user_id=p_user;
 cur:=billing_private.active_grant(p_user);
 SELECT g.id INTO nxt FROM billing_private.plan_grants g WHERE g.psychologist_id=p_user AND g.revoked_at IS NULL AND g.starts_at>now() ORDER BY g.starts_at,g.id LIMIT 1;
 SELECT o.id INTO ovr FROM billing_private.patient_limit_overrides o WHERE o.psychologist_id=p_user AND o.cleared_at IS NULL;
 SELECT COALESCE(jsonb_agg(billing_private.grant_view(x.id) ORDER BY x.created_at DESC,x.id DESC),'[]'::jsonb) INTO grants
  FROM (SELECT g.id,g.created_at FROM billing_private.plan_grants g WHERE g.psychologist_id=p_user ORDER BY g.created_at DESC,g.id DESC LIMIT 20) x;
 SELECT COALESCE(jsonb_agg(billing_private.limit_view(x.id) ORDER BY x.created_at DESC,x.id DESC),'[]'::jsonb) INTO limits
  FROM (SELECT o.id,o.created_at FROM billing_private.patient_limit_overrides o WHERE o.psychologist_id=p_user ORDER BY o.created_at DESC,o.id DESC LIMIT 20) x;
 SELECT COALESCE(jsonb_agg(f.feature ORDER BY f.feature),'[]'::jsonb) INTO features
  FROM (SELECT DISTINCT pf.feature FROM app.plan_features pf WHERE pf.enabled) f WHERE billing_private.effective_feature(p_user,f.feature);
 SELECT EXISTS(SELECT 1 FROM app.tool_beta_access WHERE psychologist_id=p_user AND enabled) INTO beta;
 program:=CASE WHEN s.status='BETA' THEN 'BETA' WHEN s.status='GUEST' THEN 'GUEST' ELSE 'NONE' END;
 subscription:=CASE WHEN s.id IS NULL THEN NULL ELSE jsonb_build_object('planCode',sp.code,'planName',sp.name,'planKind',sp.kind,'status',s.status,
   'displayStatus',CASE WHEN s.status='TRIALING' AND s.trial_ends_at<=now() THEN 'EXPIRED' WHEN s.status='ACTIVE' AND s.current_period_end<=now() THEN 'PAST_DUE' ELSE s.status END,
   'currentPeriodStart',s.current_period_start,'currentPeriodEnd',s.current_period_end,'billingCycle',s.billing_cycle,'amountCents',s.amount,'currency',s.currency,
   'validNow',billing_private.valid_subscription(p_user)) END;
 payment:=jsonb_build_object('subscriptionStatus',s.status,'paidUntil',CASE WHEN s.status IN ('ACTIVE','CANCELED','PAST_DUE','SUSPENDED') THEN s.current_period_end END,
   'pendingCheckout',EXISTS(SELECT 1 FROM billing_private.checkouts c WHERE c.psychologist_id=p_user AND c.status IN ('CREATING','READY','UNCERTAIN')),
   'lastPayment',(SELECT jsonb_build_object('status',e.status,'amountCents',e.amount,'periodStart',e.period_start,'periodEnd',e.period_end,'receivedAt',e.created_at)
     FROM app.billing_events e WHERE e.psychologist_id=p_user ORDER BY e.created_at DESC,e.id DESC LIMIT 1));
 RETURN jsonb_build_object(
  'psychologist',jsonb_build_object('id',u.id,'displayName',u.display_name,'status',u.status,'emailVerified',u.email_verified_at IS NOT NULL),
  'subscription',subscription,'payment',payment,
  'program',jsonb_build_object('kind',program,'therapeuticLibraryBetaEnabled',beta),
  'trial',jsonb_build_object('startedAt',pr.trial_started_at,'endsAt',pr.trial_ends_at,'active',COALESCE(s.status='TRIALING' AND s.trial_ends_at>now(),false)),
  'currentGrant',CASE WHEN cur IS NULL THEN NULL ELSE billing_private.grant_view(cur) END,
  'scheduledGrant',CASE WHEN nxt IS NULL THEN NULL ELSE billing_private.grant_view(nxt) END,
  'patientLimit',jsonb_build_object('default',billing_private.base_patient_limit(p_user),'individual',CASE WHEN ovr IS NULL THEN NULL ELSE (SELECT o.limit_value FROM billing_private.patient_limit_overrides o WHERE o.id=ovr) END,
    'effective',billing_private.effective_patient_limit(p_user),
    'activeRelationships',(SELECT count(*) FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=p_user AND r.status='ACTIVE')),
  'effective',jsonb_build_object('hasAccess',app.psychologist_has_access(p_user),'features',features),
  'history',jsonb_build_object('grants',grants,'patientLimits',limits));
END $$;

-- Cria concessao com plano PAGO ativo. Inicio padrao = agora (aceita de 5 minutos no passado a 30 dias no futuro); fim padrao = inicio + 30 dias;
-- duracao maxima 90 dias. Sem sobreposicao com outra concessao nao revogada. Retorna {code:'OK',id} ou um codigo de negocio.
CREATE FUNCTION admin_api.create_plan_grant(p_user uuid,p_plan uuid,p_starts_at timestamptz,p_ends_at timestamptz,p_reason_code text,p_justification text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE starts timestamptz; ends timestamptz; plan_row app.plans%ROWTYPE; gid uuid;
BEGIN
 PERFORM admin_api.require_plan_grants();
 IF p_user IS NULL OR p_plan IS NULL OR p_reason_code IS NULL OR p_reason_code NOT IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER') THEN RAISE EXCEPTION 'invalid grant' USING ERRCODE='22023'; END IF;
 IF NOT billing_private.safe_justification(p_justification) THEN RAISE EXCEPTION 'invalid justification' USING ERRCODE='22023'; END IF;
 starts:=COALESCE(p_starts_at,now());
 ends:=COALESCE(p_ends_at,starts+interval '720 hours');
 IF ends<=starts OR ends>starts+interval '2160 hours' OR starts<now()-interval '5 minutes' OR starts>now()+interval '30 days' THEN RAISE EXCEPTION 'invalid period' USING ERRCODE='22023'; END IF;
 -- Mesma ordem de travas das demais operacoes sobre a psicologa: usuario primeiro.
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','PSYCHOLOGIST_NOT_FOUND'); END IF;
 SELECT * INTO plan_row FROM app.plans WHERE id=p_plan AND active AND kind='PAID';
 IF NOT FOUND THEN RETURN jsonb_build_object('code','PLAN_NOT_GRANTABLE'); END IF;
 IF EXISTS(SELECT 1 FROM billing_private.plan_grants g WHERE g.psychologist_id=p_user AND g.revoked_at IS NULL AND g.starts_at<ends AND g.ends_at>starts) THEN RETURN jsonb_build_object('code','GRANT_OVERLAP'); END IF;
 INSERT INTO billing_private.plan_grants(psychologist_id,plan_id,starts_at,ends_at,created_by,reason_code,justification)
  VALUES(p_user,p_plan,starts,ends,app.current_user_id(),p_reason_code,p_justification) RETURNING id INTO gid;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(app.current_user_id(),'ADMIN_PLAN_GRANT_CREATED','plan_grant',gid,
  jsonb_build_object('psychologistId',p_user,'planCode',plan_row.code,'startsAt',starts,'endsAt',ends,'reasonCode',p_reason_code));
 RETURN jsonb_build_object('code','OK','id',gid);
END $$;

-- Revoga (efeito imediato) concessao vigente ou agendada. Concessao ja revogada ou vencida: GRANT_NOT_ACTIVE.
CREATE FUNCTION admin_api.revoke_plan_grant(p_grant uuid,p_reason_code text,p_justification text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g billing_private.plan_grants%ROWTYPE; plan_code text;
BEGIN
 PERFORM admin_api.require_plan_grants();
 IF p_grant IS NULL OR p_reason_code IS NULL OR p_reason_code NOT IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER') THEN RAISE EXCEPTION 'invalid revocation' USING ERRCODE='22023'; END IF;
 IF NOT billing_private.safe_justification(p_justification) THEN RAISE EXCEPTION 'invalid justification' USING ERRCODE='22023'; END IF;
 SELECT * INTO g FROM billing_private.plan_grants WHERE id=p_grant;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','GRANT_NOT_FOUND'); END IF;
 PERFORM 1 FROM app.users WHERE id=g.psychologist_id FOR UPDATE;
 SELECT * INTO g FROM billing_private.plan_grants WHERE id=p_grant FOR UPDATE;
 IF g.revoked_at IS NOT NULL OR g.ends_at<=now() THEN RETURN jsonb_build_object('code','GRANT_NOT_ACTIVE'); END IF;
 UPDATE billing_private.plan_grants SET revoked_at=now(),revoked_by=app.current_user_id(),revoke_reason_code=p_reason_code,revoke_justification=p_justification WHERE id=p_grant;
 SELECT code INTO plan_code FROM app.plans WHERE id=g.plan_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(app.current_user_id(),'ADMIN_PLAN_GRANT_REVOKED','plan_grant',p_grant,
  jsonb_build_object('psychologistId',g.psychologist_id,'planCode',plan_code,'reasonCode',p_reason_code));
 RETURN jsonb_build_object('code','OK');
END $$;

-- Limite individual (1-1000). Reduzir nao encerra vinculos; apenas bloqueia novos. Trava a linha da psicologa (mesma trava
-- de create_invitation/redeem_invitation) para nao correr com a contagem de vinculos.
CREATE FUNCTION admin_api.set_patient_limit(p_user uuid,p_limit integer,p_reason_code text,p_justification text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE new_id uuid;
BEGIN
 PERFORM admin_api.require_plan_grants();
 IF p_user IS NULL OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000 OR p_reason_code IS NULL OR p_reason_code NOT IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER') THEN RAISE EXCEPTION 'invalid limit' USING ERRCODE='22023'; END IF;
 IF NOT billing_private.safe_justification(p_justification) THEN RAISE EXCEPTION 'invalid justification' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','PSYCHOLOGIST_NOT_FOUND'); END IF;
 UPDATE billing_private.patient_limit_overrides SET cleared_at=now(),cleared_by=app.current_user_id(),clear_kind='REPLACED',clear_reason_code=p_reason_code,clear_justification=p_justification
  WHERE psychologist_id=p_user AND cleared_at IS NULL;
 INSERT INTO billing_private.patient_limit_overrides(psychologist_id,limit_value,created_by,reason_code,justification) VALUES(p_user,p_limit,app.current_user_id(),p_reason_code,p_justification) RETURNING id INTO new_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(app.current_user_id(),'ADMIN_PATIENT_LIMIT_SET','patient_limit',p_user,
  jsonb_build_object('limit',p_limit,'reasonCode',p_reason_code));
 RETURN jsonb_build_object('code','OK','id',new_id,'effectiveLimit',billing_private.effective_patient_limit(p_user));
END $$;
CREATE FUNCTION admin_api.clear_patient_limit(p_user uuid,p_reason_code text,p_justification text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_plan_grants();
 IF p_user IS NULL OR p_reason_code IS NULL OR p_reason_code NOT IN ('COMMERCIAL_AGREEMENT','COURTESY','SUPPORT','EVALUATION','ERROR_CORRECTION','OTHER') THEN RAISE EXCEPTION 'invalid limit' USING ERRCODE='22023'; END IF;
 IF NOT billing_private.safe_justification(p_justification) THEN RAISE EXCEPTION 'invalid justification' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' FOR UPDATE;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','PSYCHOLOGIST_NOT_FOUND'); END IF;
 UPDATE billing_private.patient_limit_overrides SET cleared_at=now(),cleared_by=app.current_user_id(),clear_kind='REMOVED',clear_reason_code=p_reason_code,clear_justification=p_justification
  WHERE psychologist_id=p_user AND cleared_at IS NULL;
 IF NOT FOUND THEN RETURN jsonb_build_object('code','NO_INDIVIDUAL_LIMIT'); END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe) VALUES(app.current_user_id(),'ADMIN_PATIENT_LIMIT_CLEARED','patient_limit',p_user,jsonb_build_object('reasonCode',p_reason_code));
 RETURN jsonb_build_object('code','OK','effectiveLimit',billing_private.effective_patient_limit(p_user));
END $$;
REVOKE ALL ON FUNCTION admin_api.require_plan_grants(),admin_api.has_plan_grants(),admin_api.plan_access(uuid),admin_api.create_plan_grant(uuid,uuid,timestamptz,timestamptz,text,text),
 admin_api.revoke_plan_grant(uuid,text,text),admin_api.set_patient_limit(uuid,integer,text,text),admin_api.clear_patient_limit(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.has_plan_grants(),admin_api.plan_access(uuid),admin_api.create_plan_grant(uuid,uuid,timestamptz,timestamptz,text,text),
 admin_api.revoke_plan_grant(uuid,text,text),admin_api.set_patient_limit(uuid,integer,text,text),admin_api.clear_patient_limit(uuid,text,text) TO acolira_app;
