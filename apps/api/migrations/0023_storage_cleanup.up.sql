-- Permanent deletion fences: keys are never reused, including after successful deletion.
CREATE TABLE care_private.storage_cleanup (
 id uuid PRIMARY KEY, storage_key text NOT NULL UNIQUE,
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DELETED','REVIEW')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
 claim_id uuid, lease_until timestamptz, available_at timestamptz NOT NULL DEFAULT now(),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(storage_key ~ '^session-audio/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$'),
 CHECK((claim_id IS NULL)=(lease_until IS NULL)),CHECK(status='PENDING' OR claim_id IS NULL)
);
ALTER TABLE care_private.storage_cleanup ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.storage_cleanup FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.storage_cleanup TO acolira_migrator USING(true) WITH CHECK(true);
CREATE INDEX storage_cleanup_due ON care_private.storage_cleanup(available_at,id) WHERE status='PENDING';

-- Same lock as the uploader, held from BEFORE PUT until the item/receipt commit.
-- The definer has the explicit migration_owner policy, never BYPASSRLS.
-- No content or patient identity is returned to the worker.
CREATE FUNCTION care_private.guard_storage_reference() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.audio_storage_key IS NOT NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.audio_storage_key,23));
  IF EXISTS(SELECT 1 FROM care_private.storage_cleanup WHERE storage_key=NEW.audio_storage_key) THEN
   RAISE EXCEPTION 'Storage key retired' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER storage_reference_guard BEFORE INSERT OR UPDATE OF audio_storage_key ON app.session_items FOR EACH ROW EXECUTE FUNCTION care_private.guard_storage_reference();

CREATE FUNCTION care_api.lock_storage_upload(p_key text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_key IS NULL OR p_key !~ '^session-audio/[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.wav$' THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_key,23));
 RETURN NOT EXISTS(SELECT 1 FROM care_private.storage_cleanup WHERE storage_key=p_key)
  AND NOT EXISTS(SELECT 1 FROM app.session_items WHERE audio_storage_key=p_key);
END $$;

CREATE FUNCTION care_api.stage_storage_orphan(p_id uuid,p_key text,p_modified timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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

CREATE FUNCTION care_api.claim_storage_cleanup(p_claim uuid) RETURNS TABLE(id uuid,storage_key text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.storage_cleanup;
BEGIN
 IF p_claim IS NULL THEN RAISE EXCEPTION 'Claim required' USING ERRCODE='23514'; END IF;
 UPDATE care_private.storage_cleanup SET status='REVIEW',claim_id=NULL,lease_until=NULL,updated_at=now()
 WHERE status='PENDING' AND attempts>=5 AND (lease_until IS NULL OR lease_until<=now());
 SELECT * INTO j FROM care_private.storage_cleanup q WHERE q.status='PENDING' AND q.available_at<=now()
  AND (q.lease_until IS NULL OR q.lease_until<=now()) ORDER BY q.available_at,q.id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 -- A privileged/manual repair must also fail closed: do not delete referenced objects.
 IF EXISTS(SELECT 1 FROM app.session_items WHERE audio_storage_key=j.storage_key) THEN
  UPDATE care_private.storage_cleanup SET status='REVIEW',claim_id=NULL,lease_until=NULL,updated_at=now() WHERE storage_cleanup.id=j.id;
  RETURN;
 END IF;
 UPDATE care_private.storage_cleanup SET claim_id=p_claim,lease_until=now()+interval '2 minutes',attempts=attempts+1,updated_at=now() WHERE storage_cleanup.id=j.id;
 RETURN QUERY SELECT j.id,j.storage_key;
END $$;
CREATE FUNCTION care_api.finish_storage_cleanup(p_id uuid,p_claim uuid,p_success boolean) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.storage_cleanup; result text;
BEGIN
 SELECT * INTO j FROM care_private.storage_cleanup WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS DISTINCT FROM p_claim OR j.status<>'PENDING' OR j.lease_until<=now() THEN RETURN 'SKIPPED'; END IF;
 IF p_success IS NULL THEN RAISE EXCEPTION 'Outcome required' USING ERRCODE='23514'; END IF;
 result:=CASE WHEN p_success THEN 'DELETED' WHEN j.attempts>=5 THEN 'REVIEW' ELSE 'PENDING' END;
 UPDATE care_private.storage_cleanup SET status=result,claim_id=NULL,lease_until=NULL,updated_at=now(),
 available_at=now()+CASE j.attempts WHEN 1 THEN interval '1 minute' WHEN 2 THEN interval '5 minutes' WHEN 3 THEN interval '15 minutes' ELSE interval '1 hour' END WHERE id=j.id;
 IF result IN ('DELETED','REVIEW') THEN INSERT INTO app.audit_logs(action,resource_type,resource_id) VALUES('STORAGE_CLEANUP_'||result,'storage_cleanup',j.id); END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION care_private.guard_storage_reference(),care_api.lock_storage_upload(text),care_api.stage_storage_orphan(uuid,text,timestamptz),care_api.claim_storage_cleanup(uuid),care_api.finish_storage_cleanup(uuid,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.lock_storage_upload(text),care_api.stage_storage_orphan(uuid,text,timestamptz),care_api.claim_storage_cleanup(uuid),care_api.finish_storage_cleanup(uuid,uuid,boolean) TO acolira_app;
