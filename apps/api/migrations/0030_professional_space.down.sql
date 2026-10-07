CREATE OR REPLACE FUNCTION billing_api.set_slug(p_slug text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SUBDOMAIN') OR NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES(app.current_user_id(),lower(p_slug))
 ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,updated_at=now();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;

DROP FUNCTION billing_api.clear_slug(),billing_api.public_professional_logo(text),billing_api.public_professional_space(text),care_api.patient_professional_logo(),care_api.patient_professional_space(),billing_api.clear_professional_logo(),billing_api.set_professional_logo(bytea,text),billing_api.set_professional_space(text,text,text);
ALTER TABLE app.psychologist_profiles DROP CONSTRAINT psychologist_logo_check,DROP CONSTRAINT psychologist_accent_theme_check,DROP CONSTRAINT psychologist_welcome_message_check,DROP CONSTRAINT psychologist_space_name_check;
ALTER TABLE app.psychologist_profiles DROP COLUMN branding_updated_at,DROP COLUMN logo_content_type,DROP COLUMN logo_bytes,DROP COLUMN accent_theme,DROP COLUMN welcome_message,DROP COLUMN space_name;
DELETE FROM app.plan_features WHERE feature='PROFESSIONAL_SPACE';
ALTER TABLE app.plan_features DROP CONSTRAINT plan_features_feature_check;
ALTER TABLE app.plan_features ADD CONSTRAINT plan_features_feature_check CHECK(feature IN (
 'EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','ADVANCED_REPORTS',
 'SELF_GUIDED_TOOLS','THERAPEUTIC_LIBRARY','CUSTOM_THERAPEUTIC_TOOLS'));
