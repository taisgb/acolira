-- Even completed fences protect against delayed external DELETE and key reuse.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM care_private.storage_cleanup) THEN RAISE EXCEPTION 'Storage cleanup history exists; rollback requires explicit maintenance review'; END IF;
END $$;
DROP TRIGGER storage_reference_guard ON app.session_items;
DROP FUNCTION care_private.guard_storage_reference();
DROP FUNCTION care_api.lock_storage_upload(text);
DROP FUNCTION care_api.stage_storage_orphan(uuid,text,timestamptz),care_api.claim_storage_cleanup(uuid),care_api.finish_storage_cleanup(uuid,uuid,boolean);
DROP TABLE care_private.storage_cleanup;
