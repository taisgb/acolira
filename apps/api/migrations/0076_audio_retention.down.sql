-- Rollback refuses to run while expired audio cards exist: the files are already gone.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM app.session_items WHERE audio_expired_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Expired audio items exist; rollback requires explicit maintenance review';
 END IF;
END $$;
DROP FUNCTION care_api.expire_due_audio(integer,integer);
ALTER TABLE app.session_items DROP CONSTRAINT session_items_check;
ALTER TABLE app.session_items ADD CONSTRAINT session_items_check CHECK (
 type='TEXT' AND text_content_encrypted IS NOT NULL AND jsonb_typeof(text_content_encrypted)='object' AND audio_storage_key IS NULL AND audio_duration_seconds IS NULL AND audio_size_bytes IS NULL
 OR type='AUDIO' AND text_content_encrypted IS NULL AND audio_storage_key IS NOT NULL AND audio_duration_seconds IS NOT NULL AND audio_size_bytes IS NOT NULL AND audio_duration_seconds>0 AND audio_duration_seconds<=60 AND audio_size_bytes>=44 AND audio_size_bytes<=12582912
);
ALTER TABLE app.session_items DROP COLUMN audio_legal_hold,DROP COLUMN audio_expired_at;
