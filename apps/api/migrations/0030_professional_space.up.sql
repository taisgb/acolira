-- Professional Space: Advanced personalization without white-label behavior.
-- The Acolira brand remains present; professionals can customize a bounded,
-- accessible identity for the patient experience.

ALTER TABLE app.plan_features DROP CONSTRAINT plan_features_feature_check;
ALTER TABLE app.plan_features ADD CONSTRAINT plan_features_feature_check CHECK(feature IN (
 'EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','PROFESSIONAL_SPACE','ADVANCED_REPORTS',
 'SELF_GUIDED_TOOLS','THERAPEUTIC_LIBRARY','CUSTOM_THERAPEUTIC_TOOLS'));

INSERT INTO app.plan_features(plan_id,feature,enabled)
SELECT p.id,'PROFESSIONAL_SPACE',p.code IN ('ADVANCED','GUEST','BETA')
FROM app.plans p
ON CONFLICT(plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;

ALTER TABLE app.psychologist_profiles
  ADD COLUMN space_name text,
  ADD COLUMN welcome_message text,
  ADD COLUMN accent_theme text NOT NULL DEFAULT 'SAGE',
  ADD COLUMN logo_bytes bytea,
  ADD COLUMN logo_content_type text,
  ADD COLUMN branding_updated_at timestamptz;

ALTER TABLE app.psychologist_profiles
  ADD CONSTRAINT psychologist_space_name_check CHECK(space_name IS NULL OR (space_name=btrim(space_name) AND length(space_name) BETWEEN 2 AND 80)),
  ADD CONSTRAINT psychologist_welcome_message_check CHECK(welcome_message IS NULL OR (welcome_message=btrim(welcome_message) AND length(welcome_message) BETWEEN 1 AND 240)),
  ADD CONSTRAINT psychologist_accent_theme_check CHECK(accent_theme IN ('SAGE','TEAL','BLUE','PLUM','TERRACOTTA','NEUTRAL')),
  ADD CONSTRAINT psychologist_logo_check CHECK(
    (logo_bytes IS NULL AND logo_content_type IS NULL) OR
    (logo_bytes IS NOT NULL AND logo_content_type IN ('image/png','image/jpeg','image/webp') AND octet_length(logo_bytes) BETWEEN 32 AND 524288)
  );

CREATE FUNCTION billing_api.set_professional_space(p_space_name text,p_welcome_message text,p_accent_theme text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') THEN RETURN false; END IF;
 UPDATE app.psychologist_profiles SET
   space_name=NULLIF(btrim(p_space_name),''),
   welcome_message=NULLIF(btrim(p_welcome_message),''),
   accent_theme=p_accent_theme,
   branding_updated_at=now()
 WHERE user_id=app.current_user_id();
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PROFESSIONAL_SPACE_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

CREATE FUNCTION billing_api.set_professional_logo(p_bytes bytea,p_content_type text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') THEN RETURN false; END IF;
 UPDATE app.psychologist_profiles SET logo_bytes=p_bytes,logo_content_type=p_content_type,branding_updated_at=now()
 WHERE user_id=app.current_user_id();
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PROFESSIONAL_SPACE_LOGO_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

CREATE FUNCTION billing_api.clear_professional_logo() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') THEN RETURN false; END IF;
 UPDATE app.psychologist_profiles SET logo_bytes=NULL,logo_content_type=NULL,branding_updated_at=now()
 WHERE user_id=app.current_user_id();
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PROFESSIONAL_SPACE_LOGO_CLEARED','psychologist',app.current_user_id());
 RETURN true;
END $$;

CREATE FUNCTION care_api.patient_professional_space() RETURNS jsonb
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
   'accentTheme',p.accent_theme,
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'hostname',CASE WHEN s.status='ACTIVE' THEN s.slug||'.acolira.com.br' ELSE NULL END
 ) INTO result
 FROM app.psychologist_profiles p
 JOIN app.users u ON u.id=p.user_id
 LEFT JOIN app.professional_slugs s ON s.psychologist_id=p.user_id
 WHERE p.user_id=psych;
 RETURN result;
END $$;

CREATE FUNCTION care_api.patient_professional_logo() RETURNS TABLE(content_type text,body bytea)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psych uuid; relation_count integer;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RETURN; END IF;
 SELECT count(*)::integer,(array_agg(r.psychologist_id ORDER BY r.started_at DESC,r.id DESC))[1]
 INTO relation_count,psych
 FROM app.psychologist_patient_relationships r
 JOIN app.users u ON u.id=r.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE'
 WHERE r.patient_id=app.current_user_id() AND r.status='ACTIVE';
 IF relation_count<>1 OR psych IS NULL OR NOT billing_api.has_feature(psych,'PROFESSIONAL_SPACE') THEN RETURN; END IF;
 RETURN QUERY SELECT p.logo_content_type,p.logo_bytes FROM app.psychologist_profiles p
 WHERE p.user_id=psych AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL;
END $$;


-- A professional subdomain can show only the branding deliberately published for
-- that space. It never exposes relationships, patient data or clinical content.
CREATE FUNCTION billing_api.public_professional_space(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'accentTheme',p.accent_theme,
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'hostname',s.slug||'.acolira.com.br'
 )
 FROM app.professional_slugs s
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id
 JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id
 JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id)
 LIMIT 1
$$;

CREATE FUNCTION billing_api.public_professional_logo(p_slug text) RETURNS TABLE(content_type text,body bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.logo_content_type,p.logo_bytes
 FROM app.professional_slugs s
 JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id
 JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id
 JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id)
   AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL
 LIMIT 1
$$;

-- The address is now one capability inside the Professional Space entitlement.
CREATE OR REPLACE FUNCTION billing_api.set_slug(p_slug text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') OR NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES(app.current_user_id(),lower(p_slug))
 ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,updated_at=now();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

CREATE FUNCTION billing_api.clear_slug() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 DELETE FROM app.professional_slugs WHERE psychologist_id=app.current_user_id();
 IF NOT FOUND THEN RETURN true; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CLEARED','psychologist',app.current_user_id());
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION billing_api.set_professional_space(text,text,text),billing_api.set_professional_logo(bytea,text),billing_api.clear_professional_logo(),care_api.patient_professional_space(),care_api.patient_professional_logo(),billing_api.public_professional_space(text),billing_api.public_professional_logo(text),billing_api.clear_slug() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.set_professional_space(text,text,text),billing_api.set_professional_logo(bytea,text),billing_api.clear_professional_logo(),care_api.patient_professional_space(),care_api.patient_professional_logo(),billing_api.public_professional_space(text),billing_api.public_professional_logo(text),billing_api.clear_slug() TO acolira_app;
