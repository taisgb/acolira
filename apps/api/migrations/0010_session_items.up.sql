-- Never silently disclose or discard legacy private notes. This preproduction consolidation requires empty legacy tables.
DO $$ BEGIN IF EXISTS(SELECT 1 FROM app.private_session_notes) OR EXISTS(SELECT 1 FROM app.shared_session_items) THEN RAISE EXCEPTION 'Legacy session content exists; explicit reviewed data conversion required before consolidation'; END IF; END $$;
DROP TABLE app.private_session_notes;
DROP TABLE app.shared_session_items;
DROP FUNCTION care_private.guard_shared_item();
DROP FUNCTION app.can_read_shared(uuid,uuid,uuid);
CREATE TABLE app.session_items (
 id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
 type text NOT NULL CHECK(type IN ('TEXT','AUDIO')), text_content_encrypted jsonb,
 audio_storage_key text UNIQUE, audio_duration_seconds double precision, audio_size_bytes integer,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),deleted_at timestamptz,
 CHECK((type='TEXT' AND text_content_encrypted IS NOT NULL AND jsonb_typeof(text_content_encrypted)='object' AND audio_storage_key IS NULL AND audio_duration_seconds IS NULL AND audio_size_bytes IS NULL)
 OR (type='AUDIO' AND text_content_encrypted IS NULL AND audio_storage_key IS NOT NULL AND audio_duration_seconds IS NOT NULL AND audio_size_bytes IS NOT NULL AND audio_duration_seconds>0 AND audio_duration_seconds<=60 AND audio_size_bytes BETWEEN 44 AND 12582912))
);
CREATE INDEX session_items_patient_time ON app.session_items(patient_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
ALTER TABLE app.session_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.session_items FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.session_items TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY session_items_read ON app.session_items FOR SELECT TO acolira_app USING(app.can_read_record(patient_id,created_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
CREATE POLICY session_items_create ON app.session_items FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT') AND deleted_at IS NULL
 AND (type='TEXT' OR EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.patient_id=session_items.patient_id AND r.status='ACTIVE' AND billing_api.has_feature(r.psychologist_id,'AUDIO_SESSION_ITEMS'))));
CREATE POLICY session_items_update ON app.session_items FOR UPDATE TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
GRANT SELECT ON app.session_items TO acolira_app;
GRANT INSERT(id,patient_id,type,text_content_encrypted,audio_storage_key,audio_duration_seconds,audio_size_bytes) ON app.session_items TO acolira_app;
GRANT UPDATE(text_content_encrypted,updated_at,deleted_at) ON app.session_items TO acolira_app;
CREATE FUNCTION care_private.guard_session_audio() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE candidate record;
BEGIN
 IF NEW.type='TEXT' THEN RETURN NEW; END IF;
 -- Lock professional first, as billing/status/relationship commands do, and recheck after waiting.
 FOR candidate IN SELECT r.id,r.psychologist_id FROM app.psychologist_patient_relationships r WHERE r.patient_id=NEW.patient_id AND r.status='ACTIVE' ORDER BY r.psychologist_id,r.id LOOP
  PERFORM 1 FROM app.users WHERE id=candidate.psychologist_id FOR UPDATE;
  PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=candidate.id AND patient_id=NEW.patient_id AND status='ACTIVE' FOR UPDATE;
  IF FOUND AND billing_api.has_feature(candidate.psychologist_id,'AUDIO_SESSION_ITEMS') THEN RETURN NEW; END IF;
 END LOOP;
 RAISE EXCEPTION 'denied' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION care_private.guard_session_audio() FROM PUBLIC;
CREATE TRIGGER session_items_guard BEFORE INSERT ON app.session_items FOR EACH ROW EXECUTE FUNCTION care_private.guard_session_audio();
CREATE TRIGGER session_items_audit AFTER INSERT OR UPDATE ON app.session_items FOR EACH ROW EXECUTE FUNCTION care_private.audit_content_change();
