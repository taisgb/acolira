-- Refine Professional Space without replacing existing care, auth, invitation or library architecture.
-- 0030 may already be deployed, therefore this migration only moves forward.

-- Privacy correction required by the current product contract: items in
-- "Para falar na próxima sessão" belong exclusively to the patient. Hostname,
-- relationship history and professional access never grant SELECT access.
ALTER POLICY session_items_read ON app.session_items
  USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));

ALTER TABLE app.psychologist_profiles
  ADD COLUMN space_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN public_bio text,
  ADD COLUMN patient_guidance text,
  ADD COLUMN professional_registration text,
  ADD COLUMN show_crp boolean NOT NULL DEFAULT false,
  ADD COLUMN show_bio boolean NOT NULL DEFAULT false,
  ADD COLUMN site_url text,
  ADD COLUMN scheduling_url text,
  ADD COLUMN whatsapp_url text,
  ADD COLUMN instagram_url text,
  ADD COLUMN reserved_slugs text[] NOT NULL DEFAULT '{}'::text[];

ALTER TABLE app.psychologist_profiles
  ADD CONSTRAINT psychologist_public_bio_check CHECK(public_bio IS NULL OR (public_bio=btrim(public_bio) AND length(public_bio) BETWEEN 1 AND 400)),
  ADD CONSTRAINT psychologist_patient_guidance_check CHECK(patient_guidance IS NULL OR (patient_guidance=btrim(patient_guidance) AND length(patient_guidance) BETWEEN 1 AND 500)),
  ADD CONSTRAINT psychologist_registration_check CHECK(professional_registration IS NULL OR (professional_registration=btrim(professional_registration) AND length(professional_registration) BETWEEN 2 AND 40)),
  ADD CONSTRAINT psychologist_site_url_check CHECK(site_url IS NULL OR (length(site_url)<=500 AND site_url ~ '^https://[^[:space:]]+$')),
  ADD CONSTRAINT psychologist_scheduling_url_check CHECK(scheduling_url IS NULL OR (length(scheduling_url)<=500 AND scheduling_url ~ '^https://[^[:space:]]+$')),
  ADD CONSTRAINT psychologist_whatsapp_url_check CHECK(whatsapp_url IS NULL OR (length(whatsapp_url)<=500 AND whatsapp_url ~ '^https://[^[:space:]]+$')),
  ADD CONSTRAINT psychologist_instagram_url_check CHECK(instagram_url IS NULL OR (length(instagram_url)<=500 AND instagram_url ~ '^https://[^[:space:]]+$')),
  ADD CONSTRAINT psychologist_reserved_slugs_check CHECK(array_position(reserved_slugs,NULL) IS NULL);

-- Preserve spaces already configured by 0030. A professional can later disable the
-- space without deleting any settings.
UPDATE app.psychologist_profiles p
SET space_enabled=true
WHERE p.space_name IS NOT NULL
   OR p.welcome_message IS NOT NULL
   OR p.logo_bytes IS NOT NULL
   OR EXISTS(SELECT 1 FROM app.professional_slugs s WHERE s.psychologist_id=p.user_id AND s.status='ACTIVE');

UPDATE app.psychologist_profiles p
SET reserved_slugs=ARRAY[s.slug]
FROM app.professional_slugs s
WHERE s.psychologist_id=p.user_id AND s.status='ACTIVE';

CREATE FUNCTION billing_api.set_professional_space(
  p_space_name text,
  p_welcome_message text,
  p_accent_theme text,
  p_active boolean,
  p_public_bio text,
  p_patient_guidance text,
  p_registration text,
  p_show_crp boolean,
  p_show_bio boolean,
  p_site_url text,
  p_scheduling_url text,
  p_whatsapp_url text,
  p_instagram_url text
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') THEN RETURN false; END IF;
 UPDATE app.psychologist_profiles SET
   space_name=NULLIF(btrim(p_space_name),''),
   welcome_message=NULLIF(btrim(p_welcome_message),''),
   accent_theme=p_accent_theme,
   space_enabled=p_active,
   public_bio=NULLIF(btrim(p_public_bio),''),
   patient_guidance=NULLIF(btrim(p_patient_guidance),''),
   professional_registration=NULLIF(btrim(p_registration),''),
   show_crp=p_show_crp,
   show_bio=p_show_bio,
   site_url=NULLIF(btrim(p_site_url),''),
   scheduling_url=NULLIF(btrim(p_scheduling_url),''),
   whatsapp_url=NULLIF(btrim(p_whatsapp_url),''),
   instagram_url=NULLIF(btrim(p_instagram_url),''),
   branding_updated_at=now()
 WHERE user_id=app.current_user_id();
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PROFESSIONAL_SPACE_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

CREATE FUNCTION billing_api.professional_slug_available(p_slug text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE normalized text:=lower(btrim(p_slug));
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') THEN RETURN false; END IF;
 IF normalized !~ '^[a-z][a-z0-9-]{2,39}$' OR normalized ~ '--|-$' THEN RETURN false; END IF;
 IF normalized IN ('www','app','api','admin','mail','email','help','ajuda','suporte','support','status','blog','beta','dev','staging','test','teste','login','signup','cadastro','auth','account','conta','billing','pagamento','payments','privacy','privacidade','terms','termos','acolira','cdn','static','assets','localhost') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs s WHERE s.slug=normalized AND s.psychologist_id<>app.current_user_id()) THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.psychologist_profiles p WHERE p.user_id<>app.current_user_id() AND normalized=ANY(p.reserved_slugs)) THEN RETURN false; END IF;
 RETURN true;
END $$;

CREATE OR REPLACE FUNCTION billing_api.set_slug(p_slug text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE normalized text:=lower(btrim(p_slug));
BEGIN
 IF NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') OR NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 IF NOT billing_api.professional_slug_available(normalized) THEN RAISE EXCEPTION 'slug unavailable' USING ERRCODE='23505'; END IF;
 UPDATE app.psychologist_profiles SET
   reserved_slugs=CASE WHEN normalized=ANY(reserved_slugs) THEN reserved_slugs ELSE array_append(reserved_slugs,normalized) END,
   branding_updated_at=now()
 WHERE user_id=app.current_user_id();
 INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES(app.current_user_id(),normalized)
 ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,status='ACTIVE',updated_at=now();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

-- Clearing the active address never releases it to another professional. The
-- reservation remains in psychologist_profiles.reserved_slugs.
CREATE OR REPLACE FUNCTION billing_api.clear_slug() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 DELETE FROM app.professional_slugs WHERE psychologist_id=app.current_user_id();
 IF NOT FOUND THEN RETURN true; END IF;
 UPDATE app.psychologist_profiles SET branding_updated_at=now() WHERE user_id=app.current_user_id();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CLEARED','psychologist',app.current_user_id());
 RETURN true;
END $$;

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
   'logoAvailable',p.logo_bytes IS NOT NULL,
   'slug',CASE WHEN s.status='ACTIVE' THEN s.slug ELSE NULL END
 ) INTO result
 FROM app.psychologist_profiles p
 JOIN app.users u ON u.id=p.user_id
 LEFT JOIN app.professional_slugs s ON s.psychologist_id=p.user_id
 WHERE p.user_id=psych AND p.space_enabled;
 RETURN result;
END $$;

CREATE FUNCTION care_api.patient_professional_space_by_slug(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'welcomeMessage',p.welcome_message,
   'guidance',p.patient_guidance,
   'accentTheme',p.accent_theme,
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

CREATE OR REPLACE FUNCTION care_api.patient_professional_logo() RETURNS TABLE(content_type text,body bytea)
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
 WHERE p.user_id=psych AND p.space_enabled AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL;
END $$;

CREATE OR REPLACE FUNCTION billing_api.public_professional_space(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
   'professionalName',u.display_name,
   'spaceName',COALESCE(p.space_name,u.display_name),
   'welcomeMessage',p.welcome_message,
   'publicBio',CASE WHEN p.show_bio THEN p.public_bio ELSE NULL END,
   'registration',CASE WHEN p.show_crp THEN p.professional_registration ELSE NULL END,
   'accentTheme',p.accent_theme,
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

REVOKE ALL ON FUNCTION billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text),billing_api.professional_slug_available(text),care_api.patient_professional_space_by_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text),billing_api.professional_slug_available(text),care_api.patient_professional_space_by_slug(text) TO acolira_app;
