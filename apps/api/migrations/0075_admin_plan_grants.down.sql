-- Reversao da 0075. O que se perde: concessoes de plano, limites individuais (e seus historicos), permissoes administrativas
-- e os registros de auditoria das acoes novas (metadados nao cabem no CHECK anterior; ficam sem metadados). Consumidores
-- (acesso, capacidades, limite, espaco profissional e biblioteca) voltam exatamente as definicoes vigentes antes da 0075.
CREATE OR REPLACE FUNCTION app.psychologist_has_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.users u JOIN app.subscriptions s ON s.psychologist_id=u.id
   JOIN app.plan_features f ON f.plan_id=s.plan_id AND f.feature='EMOTIONAL_HISTORY' AND f.enabled
   WHERE u.id=p_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
   AND billing_private.valid_subscription(p_id))
$$;
CREATE OR REPLACE FUNCTION billing_api.has_feature(p_id uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app.psychologist_has_access(p_id) AND EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plan_features f ON f.plan_id=s.plan_id WHERE s.psychologist_id=p_id AND f.feature=p_feature AND f.enabled)
 AND (p_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') OR app.is_active_actor('PATIENT') AND EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=p_id AND r.patient_id=app.current_user_id() AND r.status='ACTIVE'))
$$;
CREATE OR REPLACE FUNCTION billing_api.entitlements() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE(jsonb_object_agg(f.feature,billing_api.has_feature(s.psychologist_id,f.feature)),'{}') || jsonb_build_object('PATIENT_LIMIT',CASE WHEN app.psychologist_has_access(app.current_user_id()) THEN billing_private.patient_limit(app.current_user_id()) ELSE 0 END)
 FROM app.subscriptions s JOIN app.plan_features f ON f.plan_id=s.plan_id WHERE s.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
CREATE OR REPLACE FUNCTION billing_private.patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN s.status='TRIALING' THEN pp.patient_limit ELSE p.patient_limit END
 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id JOIN app.psychologist_profiles pp ON pp.user_id=s.psychologist_id
 WHERE s.psychologist_id=p_id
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
 JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id
 JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id)
 LIMIT 1
$$;
CREATE OR REPLACE FUNCTION billing_api.public_professional_logo(p_slug text) RETURNS TABLE(content_type text,body bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.logo_content_type,p.logo_bytes
 FROM app.professional_slugs s
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id AND p.space_enabled
 JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id
 JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id)
   AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL
 LIMIT 1
$$;
CREATE OR REPLACE FUNCTION app.tool_professional_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT billing_api.has_feature(p_id,'THERAPEUTIC_LIBRARY') AND EXISTS(SELECT 1 FROM app.tool_beta_access WHERE psychologist_id=p_id AND enabled)
$$;

DROP FUNCTION admin_api.clear_patient_limit(uuid,text,text);
DROP FUNCTION admin_api.set_patient_limit(uuid,integer,text,text);
DROP FUNCTION admin_api.revoke_plan_grant(uuid,text,text);
DROP FUNCTION admin_api.create_plan_grant(uuid,uuid,timestamptz,timestamptz,text,text);
DROP FUNCTION admin_api.plan_access(uuid);
DROP FUNCTION admin_api.has_plan_grants();
DROP FUNCTION admin_api.require_plan_grants();
DROP FUNCTION auth_private.set_admin_permission(text,text,boolean,text);
DROP FUNCTION auth_private.admin_permission_active(uuid,text);
DROP FUNCTION billing_private.limit_view(uuid);
DROP FUNCTION billing_private.grant_view(uuid);
DROP FUNCTION billing_private.effective_patient_limit(uuid);
DROP FUNCTION billing_private.base_patient_limit(uuid);
DROP FUNCTION billing_private.subscription_patient_limit(uuid);
DROP FUNCTION billing_private.effective_feature(uuid,text);
DROP FUNCTION billing_private.grant_feature(uuid,text);
DROP FUNCTION billing_private.effective_access(uuid);
DROP FUNCTION billing_private.active_grant(uuid);
DROP FUNCTION billing_private.safe_justification(text);

UPDATE app.audit_logs SET metadata_safe='{}'::jsonb WHERE action IN ('ADMIN_PLAN_GRANT_CREATED','ADMIN_PLAN_GRANT_REVOKED','ADMIN_PATIENT_LIMIT_SET','ADMIN_PATIENT_LIMIT_CLEARED','ADMIN_PERMISSION_GRANTED','ADMIN_PERMISSION_REVOKED');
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
 ));

DROP TABLE billing_private.patient_limit_overrides;
DROP TABLE billing_private.plan_grants;
DROP TABLE auth_private.admin_permissions;
