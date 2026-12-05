-- Retention of next-session audio: the file is removed after the retention period, the card stays as "expired".
-- Expiry only drops the DB reference and queues the object in the existing deletion queue
-- (care_private.storage_cleanup); the StorageCleanupWorker removes the file with retries and audit.
ALTER TABLE app.session_items
 ADD COLUMN audio_expired_at timestamptz,
 ADD COLUMN audio_legal_hold boolean NOT NULL DEFAULT false;

ALTER TABLE app.session_items DROP CONSTRAINT session_items_check;
ALTER TABLE app.session_items ADD CONSTRAINT session_items_check CHECK (
 (type='TEXT' AND text_content_encrypted IS NOT NULL AND jsonb_typeof(text_content_encrypted)='object'
  AND audio_storage_key IS NULL AND audio_duration_seconds IS NULL AND audio_size_bytes IS NULL AND audio_expired_at IS NULL)
 OR (type='AUDIO' AND text_content_encrypted IS NULL
  AND audio_duration_seconds IS NOT NULL AND audio_size_bytes IS NOT NULL
  AND audio_duration_seconds>0 AND audio_duration_seconds<=60 AND audio_size_bytes>=44 AND audio_size_bytes<=12582912
  AND ((audio_storage_key IS NOT NULL AND audio_expired_at IS NULL) OR (audio_storage_key IS NULL AND audio_expired_at IS NOT NULL)))
);

CREATE FUNCTION care_api.expire_due_audio(p_retention_days integer,p_limit integer) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r record; n integer:=0;
BEGIN
 IF p_retention_days IS NULL OR p_retention_days NOT BETWEEN 1 AND 3650 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  RAISE EXCEPTION 'Invalid retention parameters' USING ERRCODE='22023';
 END IF;
 FOR r IN SELECT id,audio_storage_key FROM app.session_items
  WHERE type='AUDIO' AND audio_storage_key IS NOT NULL AND audio_expired_at IS NULL AND NOT audio_legal_hold
   AND created_at<=now()-make_interval(days=>p_retention_days)
  ORDER BY created_at,id LIMIT p_limit FOR UPDATE SKIP LOCKED
 LOOP
  -- Same lock as the uploader/cleanup scanner, then fence the key before dropping the reference.
  PERFORM pg_advisory_xact_lock(hashtextextended(r.audio_storage_key,23));
  INSERT INTO care_private.storage_cleanup(id,storage_key) VALUES(gen_random_uuid(),r.audio_storage_key) ON CONFLICT(storage_key) DO NOTHING;
  UPDATE app.session_items SET audio_storage_key=NULL,audio_expired_at=now() WHERE id=r.id;
  INSERT INTO app.audit_logs(action,resource_type,resource_id) VALUES('SESSION_AUDIO_EXPIRED','session_items',r.id);
  n:=n+1;
 END LOOP;
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION care_api.expire_due_audio(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.expire_due_audio(integer,integer) TO acolira_app;
