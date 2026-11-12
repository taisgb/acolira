-- 0048: optional professional brand color, without changing existing named palettes.
-- New feature grants mirror ADVANCED for GUEST and BETA, preserving plan limits.
-- PostgreSQL 17; migration runs under acolira_migrator in one transaction.

ALTER TABLE app.psychologist_profiles
  ADD COLUMN accent_hex text
  CONSTRAINT psychologist_accent_hex_check
  CHECK (accent_hex IS NULL OR accent_hex ~ '^#[0-9A-Fa-f]{6}$');

ALTER TABLE app.plan_features DROP CONSTRAINT plan_features_feature_check;
ALTER TABLE app.plan_features ADD CONSTRAINT plan_features_feature_check CHECK(feature IN (
 'EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','PROFESSIONAL_SPACE','CUSTOM_SPACE_COLOR','ADVANCED_REPORTS',
 'SELF_GUIDED_TOOLS','THERAPEUTIC_LIBRARY','CUSTOM_THERAPEUTIC_TOOLS'));

-- Internal plans share the advanced feature, not its patient/guest quotas.
INSERT INTO app.plan_features (plan_id, feature, enabled)
SELECT p.id, 'CUSTOM_SPACE_COLOR', p.code IN ('ADVANCED', 'BETA', 'GUEST')
FROM app.plans AS p
ON CONFLICT (plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;

-- Preserve the 13-argument setter for old clients; add a 15-argument overload.
-- Only an entitled psychologist can change accent_hex. The existing setter
-- performs the ordinary access checks and audit logging.
CREATE FUNCTION billing_api.set_professional_space(
  p_space_name text, p_welcome_message text, p_accent_theme text,
  p_active boolean, p_public_bio text, p_patient_guidance text,
  p_registration text, p_show_crp boolean, p_show_bio boolean,
  p_site_url text, p_scheduling_url text, p_whatsapp_url text,
  p_instagram_url text, p_accent_hex text, p_update_hex boolean
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_update_hex IS TRUE AND (
    NOT app.is_active_actor('PSYCHOLOGIST') OR
    NOT billing_api.has_feature(app.current_user_id(), 'CUSTOM_SPACE_COLOR')
  ) THEN
    RETURN false;
  END IF;

  IF NOT billing_api.set_professional_space(
    p_space_name, p_welcome_message, p_accent_theme,
    p_active, p_public_bio, p_patient_guidance,
    p_registration, p_show_crp, p_show_bio,
    p_site_url, p_scheduling_url, p_whatsapp_url, p_instagram_url
  ) THEN
    RETURN false;
  END IF;

  IF p_update_hex IS TRUE THEN
    UPDATE app.psychologist_profiles
       SET accent_hex=upper(p_accent_hex)
     WHERE user_id=app.current_user_id();
    IF NOT FOUND THEN RETURN false; END IF;
  END IF;
  RETURN true;
END $$;

REVOKE ALL ON FUNCTION billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text,text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text,text,boolean) TO acolira_app;

-- Patient/public exposure is conditional on the professional's live entitlement.
-- A stored color survives downgrades but is not returned without permission.
CREATE OR REPLACE FUNCTION care_api.patient_professional_space() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psych uuid; relation_count integer; result jsonb;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RETURN NULL; END IF;
 SELECT count(*)::integer,(array_agg(r.psychologist_id ORDER BY r.started_at DESC,r.id DESC))[1]
 INTO relation_count,psych
 FROM app.psychologist_patient_relationships r
 JOIN app.users u ON u.id=r.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE'
 WHERE r.patient_id=app.current_user_id() AND r.status='ACTIVE';
 IF relation_count<>1 OR psych IS NULL OR NOT billing_api.has_feature(psych,'PROFESSIONAL_SPACE') THEN RETURN NULL; END IF;
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'welcomeMessage',p.welcome_message,
   'guidance',p.patient_guidance,
   'accentTheme',p.accent_theme,
   'accentHex',CASE WHEN billing_api.has_feature(p.user_id,'CUSTOM_SPACE_COLOR') THEN p.accent_hex ELSE NULL END,
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'slug',CASE WHEN s.status='ACTIVE' THEN s.slug ELSE NULL END
 ) INTO result
 FROM app.psychologist_profiles p
 JOIN app.users u ON u.id=p.user_id
 LEFT JOIN app.professional_slugs s ON s.psychologist_id=p.user_id
 WHERE p.user_id=psych AND p.space_enabled;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION care_api.patient_professional_space_by_slug(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'welcomeMessage',p.welcome_message,
   'guidance',p.patient_guidance,
   'accentTheme',p.accent_theme,
   'accentHex',CASE WHEN billing_api.has_feature(p.user_id,'CUSTOM_SPACE_COLOR') THEN p.accent_hex ELSE NULL END,
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'slug',s.slug
 )
 FROM app.professional_slugs s
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id AND p.space_enabled
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE'
 JOIN app.psychologist_patient_relationships r ON r.psychologist_id=s.psychologist_id AND r.patient_id=app.current_user_id() AND r.status='ACTIVE'
 WHERE app.is_active_actor('PATIENT') AND s.slug=lower(p_slug) AND s.status='ACTIVE'
   AND billing_api.has_feature(s.psychologist_id,'PROFESSIONAL_SPACE')
 LIMIT 1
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
