-- Rollback refuses to invalidate any existing AAC keys or deletion fences.
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM app.session_items WHERE audio_storage_key LIKE 'session-audio/%.m4a')
 OR EXISTS (SELECT 1 FROM care_private.storage_cleanup WHERE storage_key LIKE 'session-audio/%.m4a') THEN
  RAISE EXCEPTION 'AAC keys or deletion fences exist; reverting to WAV-only requires explicit maintenance review';
 END IF;
END $$;
ALTER TABLE care_private.storage_cleanup DROP CONSTRAINT storage_cleanup_storage_key_check;
ALTER TABLE care_private.storage_cleanup ADD CONSTRAINT storage_cleanup_storage_key_check
 CHECK(storage_key ~ '^session-audio/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$');

CREATE OR REPLACE FUNCTION care_api.lock_storage_upload(p_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_key IS NULL OR p_key !~ '^session-audio/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_key,23));
 RETURN NOT EXISTS(SELECT 1 FROM care_private.storage_cleanup WHERE storage_key=p_key)
  AND NOT EXISTS(SELECT 1 FROM app.session_items WHERE audio_storage_key=p_key);
END $$;

CREATE OR REPLACE FUNCTION care_api.stage_storage_orphan(p_id uuid,p_key text,p_modified timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_id IS NULL OR p_key IS NULL OR p_key !~ '^session-audio/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$'
  OR p_modified IS NULL OR NOT isfinite(p_modified) OR p_modified>clock_timestamp()-interval '24 hours' THEN RETURN false; END IF;
 IF NOT pg_try_advisory_xact_lock(hashtextextended(p_key,23)) THEN RETURN false; END IF;
 -- Deliberately includes soft-deleted items, blocked accounts and ended relationships.
 IF EXISTS(SELECT 1 FROM app.session_items WHERE audio_storage_key=p_key) THEN RETURN false; END IF;
 INSERT INTO care_private.storage_cleanup(id,storage_key) VALUES(p_id,p_key) ON CONFLICT(storage_key) DO UPDATE
 SET status='PENDING',attempts=0,available_at=now(),updated_at=now()
 WHERE storage_cleanup.status='DELETED' AND storage_cleanup.updated_at<now()-interval '24 hours';
 RETURN FOUND;
END $$;
