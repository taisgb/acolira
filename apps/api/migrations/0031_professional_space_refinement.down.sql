-- Restore the pre-0031 sharing policy if this refinement is rolled back.
ALTER POLICY session_items_read ON app.session_items
  USING(app.can_read_record(patient_id,created_at) AND app.can_read_record(patient_id,authored_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));

DROP FUNCTION IF EXISTS care_api.patient_professional_space_by_slug(text);
DROP FUNCTION IF EXISTS billing_api.professional_slug_available(text);
DROP FUNCTION IF EXISTS billing_api.set_professional_space(text,text,text,boolean,text,text,text,boolean,boolean,text,text,text,text);

-- Restore the 0030 implementations used before this refinement.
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
 SELECT jsonb_build_object('professionalName',u.display_name,'spaceName',COALESCE(p.space_name,u.display_name),'welcomeMessage',p.welcome_message,'accentTheme',p.accent_theme,'logoAvailable',p.logo_bytes IS NOT NULL,'hostname',CASE WHEN s.status='ACTIVE' THEN s.slug||'.acolira.com.br' ELSE NULL END)
 INTO result FROM app.psychologist_profiles p JOIN app.users u ON u.id=p.user_id LEFT JOIN app.professional_slugs s ON s.psychologist_id=p.user_id WHERE p.user_id=psych;
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION billing_api.public_professional_space(p_slug text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('professionalName',u.display_name,'spaceName',COALESCE(p.space_name,u.display_name),'accentTheme',p.accent_theme,'logoAvailable',p.logo_bytes IS NOT NULL,'hostname',s.slug||'.acolira.com.br')
 FROM app.professional_slugs s JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id
 JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id) LIMIT 1
$$;

CREATE OR REPLACE FUNCTION billing_api.public_professional_logo(p_slug text) RETURNS TABLE(content_type text,body bytea)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.logo_content_type,p.logo_bytes FROM app.professional_slugs s JOIN app.users u ON u.id=s.psychologist_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
 JOIN app.psychologist_profiles p ON p.user_id=s.psychologist_id JOIN app.subscriptions sub ON sub.psychologist_id=s.psychologist_id JOIN app.plan_features f ON f.plan_id=sub.plan_id AND f.feature='PROFESSIONAL_SPACE' AND f.enabled
 WHERE s.slug=lower(p_slug) AND s.status='ACTIVE' AND billing_private.valid_subscription(s.psychologist_id) AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL LIMIT 1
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
 WHERE p.user_id=psych AND p.logo_bytes IS NOT NULL AND p.logo_content_type IS NOT NULL;
END $$;

CREATE OR REPLACE FUNCTION billing_api.set_slug(p_slug text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SPACE') OR NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES(app.current_user_id(),lower(p_slug)) ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,updated_at=now();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CHANGED','psychologist',app.current_user_id()); RETURN true;
END $$;

CREATE OR REPLACE FUNCTION billing_api.clear_slug() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 DELETE FROM app.professional_slugs WHERE psychologist_id=app.current_user_id();
 IF NOT FOUND THEN RETURN true; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CLEARED','psychologist',app.current_user_id());
 RETURN true;
END $$;

ALTER TABLE app.psychologist_profiles
  DROP CONSTRAINT psychologist_reserved_slugs_check,
  DROP CONSTRAINT psychologist_instagram_url_check,
  DROP CONSTRAINT psychologist_whatsapp_url_check,
  DROP CONSTRAINT psychologist_scheduling_url_check,
  DROP CONSTRAINT psychologist_site_url_check,
  DROP CONSTRAINT psychologist_registration_check,
  DROP CONSTRAINT psychologist_patient_guidance_check,
  DROP CONSTRAINT psychologist_public_bio_check;
ALTER TABLE app.psychologist_profiles
  DROP COLUMN reserved_slugs,
  DROP COLUMN instagram_url,
  DROP COLUMN whatsapp_url,
  DROP COLUMN scheduling_url,
  DROP COLUMN site_url,
  DROP COLUMN show_bio,
  DROP COLUMN show_crp,
  DROP COLUMN professional_registration,
  DROP COLUMN patient_guidance,
  DROP COLUMN public_bio,
  DROP COLUMN space_enabled;
