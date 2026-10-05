CREATE TABLE app.shared_session_items (
 id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
 psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id), relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),
 type text NOT NULL CHECK(type IN ('TEXT','AUDIO')), text_content_encrypted jsonb,
 audio_storage_key text UNIQUE, audio_duration_seconds double precision, audio_size_bytes integer,
 shared_at timestamptz NOT NULL DEFAULT now(),created_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz,
 CHECK((type='TEXT' AND text_content_encrypted IS NOT NULL AND jsonb_typeof(text_content_encrypted)='object' AND audio_storage_key IS NULL AND audio_duration_seconds IS NULL AND audio_size_bytes IS NULL)
 OR (type='AUDIO' AND text_content_encrypted IS NULL AND audio_storage_key IS NOT NULL AND audio_duration_seconds IS NOT NULL AND audio_size_bytes IS NOT NULL AND audio_duration_seconds>0 AND audio_duration_seconds<=60 AND audio_size_bytes BETWEEN 44 AND 12582912))
);
CREATE INDEX shared_relationship_time ON app.shared_session_items(relationship_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
ALTER TABLE app.shared_session_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.shared_session_items FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.shared_session_items TO acolira_migrator USING(true) WITH CHECK(true);
CREATE FUNCTION app.can_read_shared(p_patient uuid,p_psychologist uuid,p_relationship uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT (p_patient=app.current_user_id() AND app.is_active_actor('PATIENT')) OR
 (p_psychologist=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') AND app.psychologist_has_access(p_psychologist) AND EXISTS(
 SELECT 1 FROM app.psychologist_patient_relationships r JOIN app.users u ON u.id=r.patient_id
 WHERE r.id=p_relationship AND r.patient_id=p_patient AND r.psychologist_id=p_psychologist AND r.status='ACTIVE' AND u.status='ACTIVE' AND u.role='PATIENT'))
$$;
REVOKE ALL ON FUNCTION app.can_read_shared(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_read_shared(uuid,uuid,uuid) TO acolira_app;
CREATE POLICY shared_read ON app.shared_session_items FOR SELECT TO acolira_app USING(app.can_read_shared(patient_id,psychologist_id,relationship_id) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
CREATE POLICY shared_create ON app.shared_session_items FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT') AND deleted_at IS NULL
 AND billing_api.has_feature(psychologist_id,CASE WHEN type='AUDIO' THEN 'AUDIO_SESSION_ITEMS' ELSE 'TEXT_SESSION_ITEMS' END)
 AND EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.id=shared_session_items.relationship_id AND r.patient_id=shared_session_items.patient_id AND r.psychologist_id=shared_session_items.psychologist_id AND r.status='ACTIVE'));
CREATE POLICY shared_remove ON app.shared_session_items FOR UPDATE TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
GRANT SELECT ON app.shared_session_items TO acolira_app;
GRANT INSERT(id,patient_id,psychologist_id,relationship_id,type,text_content_encrypted,audio_storage_key,audio_duration_seconds,audio_size_bytes) ON app.shared_session_items TO acolira_app;
GRANT UPDATE(deleted_at) ON app.shared_session_items TO acolira_app;
CREATE FUNCTION care_private.guard_shared_item() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM app.users WHERE id=NEW.psychologist_id FOR UPDATE;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=NEW.relationship_id AND patient_id=NEW.patient_id AND psychologist_id=NEW.psychologist_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT billing_api.has_feature(NEW.psychologist_id,CASE WHEN NEW.type='AUDIO' THEN 'AUDIO_SESSION_ITEMS' ELSE 'TEXT_SESSION_ITEMS' END) THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER shared_guard BEFORE INSERT ON app.shared_session_items FOR EACH ROW EXECUTE FUNCTION care_private.guard_shared_item();
CREATE TRIGGER shared_audit AFTER INSERT OR UPDATE ON app.shared_session_items FOR EACH ROW EXECUTE FUNCTION care_private.audit_content_change();

CREATE TABLE app.professional_slugs (
 psychologist_id uuid PRIMARY KEY REFERENCES app.psychologist_profiles(user_id),slug text UNIQUE NOT NULL CHECK(slug ~ '^[a-z][a-z0-9-]{2,39}$' AND slug !~ '--|-$'),
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','SUSPENDED')),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(slug NOT IN ('www','api','app','admin','acolira','auth','billing','mail','support','suporte','help','status','cdn','static','assets','localhost','test','teste','dev'))
);
ALTER TABLE app.professional_slugs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.professional_slugs FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.professional_slugs TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY slug_owner ON app.professional_slugs FOR SELECT TO acolira_app USING(psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST'));
GRANT SELECT ON app.professional_slugs TO acolira_app;
CREATE FUNCTION billing_api.set_slug(p_slug text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT billing_api.has_feature(app.current_user_id(),'PROFESSIONAL_SUBDOMAIN') OR NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM app.professional_slugs WHERE psychologist_id=app.current_user_id() AND status='SUSPENDED') THEN RETURN false; END IF;
 INSERT INTO app.professional_slugs(psychologist_id,slug) VALUES(app.current_user_id(),lower(p_slug))
 ON CONFLICT(psychologist_id) DO UPDATE SET slug=EXCLUDED.slug,updated_at=now();
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PROFESSIONAL_SLUG_CHANGED','psychologist',app.current_user_id());
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION billing_api.set_slug(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.set_slug(text) TO acolira_app;
