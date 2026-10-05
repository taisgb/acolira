-- Rollback would erase deduplication history. Never do that silently with real data.
DO $$ BEGIN IF EXISTS(SELECT 1 FROM app.sync_operations) OR EXISTS(SELECT 1 FROM app.emotional_records WHERE client_generated_id IS NOT NULL) OR EXISTS(SELECT 1 FROM app.session_items WHERE client_generated_id IS NOT NULL) THEN RAISE EXCEPTION 'Offline sync data exists; reviewed retention migration required'; END IF; END $$;
DROP TABLE app.sync_operations;
DROP TRIGGER emotional_version ON app.emotional_records;
DROP TRIGGER session_version ON app.session_items;
DROP FUNCTION care_private.bump_content_version();
ALTER POLICY record_read ON app.emotional_records USING(app.can_read_record(patient_id,occurred_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
ALTER POLICY session_items_read ON app.session_items USING(app.can_read_record(patient_id,created_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
ALTER TABLE app.emotional_records DROP COLUMN client_generated_id,DROP COLUMN version;
ALTER TABLE app.session_items DROP COLUMN client_generated_id,DROP COLUMN authored_at,DROP COLUMN version;
