CREATE TABLE billing_private.recovery_jobs (
 checkout_id uuid PRIMARY KEY REFERENCES billing_private.checkouts(id),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','DONE','CANCELED','REVIEW')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 6),
 available_at timestamptz NOT NULL DEFAULT now()+interval '2 minutes',
 expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
 claim_id uuid,lease_until timestamptz,
 last_code text CHECK(last_code IN ('RECONCILIATION_REQUIRED','PROVIDER_UNAVAILABLE','INTERNAL_RETRY','EXHAUSTED','EXPIRED','ACCOUNT_INACTIVE')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((claim_id IS NULL)=(lease_until IS NULL)),
 CHECK(status='PENDING' OR claim_id IS NULL)
);
CREATE INDEX billing_recovery_due ON billing_private.recovery_jobs(available_at,checkout_id) WHERE status='PENDING';
ALTER TABLE billing_private.recovery_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.recovery_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON billing_private.recovery_jobs TO acolira_migrator USING(true) WITH CHECK(true);

CREATE FUNCTION billing_private.queue_checkout_recovery() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status IN ('CREATING','UNCERTAIN') THEN
   INSERT INTO billing_private.recovery_jobs(checkout_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;
 ELSIF NEW.status='CANCELED' THEN
   UPDATE billing_private.recovery_jobs SET status='CANCELED',claim_id=NULL,lease_until=NULL,updated_at=now()
     WHERE checkout_id=NEW.id AND status IN ('PENDING','REVIEW');
 ELSIF NEW.status='READY' AND NEW.checkout_url IS NOT NULL THEN
   UPDATE billing_private.recovery_jobs SET status='DONE',last_code=NULL,updated_at=now()
     WHERE checkout_id=NEW.id AND status IN ('PENDING','REVIEW') AND claim_id IS NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER checkout_recovery_queue AFTER INSERT OR UPDATE OF status ON billing_private.checkouts
 FOR EACH ROW EXECUTE FUNCTION billing_private.queue_checkout_recovery();
INSERT INTO billing_private.recovery_jobs(checkout_id) SELECT id FROM billing_private.checkouts WHERE status IN ('CREATING','UNCERTAIN');

-- Internal worker functions expose operational references only, never clinical data.
CREATE FUNCTION billing_api.claim_checkout_recovery(p_claim uuid) RETURNS TABLE(checkout_id uuid,psychologist_id uuid,claim_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE selected_id uuid; terminal record;
BEGIN
 IF p_claim IS NULL THEN RAISE EXCEPTION 'claim required' USING ERRCODE='23514'; END IF;
 FOR terminal IN
   UPDATE billing_private.recovery_jobs j SET status=CASE WHEN u.status<>'ACTIVE' OR u.role<>'PSYCHOLOGIST' THEN 'CANCELED' ELSE 'REVIEW' END,
     last_code=CASE WHEN u.status<>'ACTIVE' OR u.role<>'PSYCHOLOGIST' THEN 'ACCOUNT_INACTIVE' WHEN j.expires_at<=now() THEN 'EXPIRED' ELSE 'EXHAUSTED' END,
     claim_id=NULL,lease_until=NULL,updated_at=now()
   FROM billing_private.checkouts c JOIN app.users u ON u.id=c.psychologist_id
   WHERE j.checkout_id=c.id AND j.status='PENDING' AND (j.lease_until IS NULL OR j.lease_until<=now())
     AND (j.expires_at<=now() OR j.attempts>=6 OR u.status<>'ACTIVE' OR u.role<>'PSYCHOLOGIST')
   RETURNING j.checkout_id,c.psychologist_id,j.status
 LOOP
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
     VALUES(NULL,CASE WHEN terminal.status='REVIEW' THEN 'CHECKOUT_RECOVERY_REVIEW' ELSE 'CHECKOUT_RECOVERY_CANCELED' END,'checkout',terminal.checkout_id);
 END LOOP;
 SELECT j.checkout_id INTO selected_id FROM billing_private.recovery_jobs j
   WHERE j.status='PENDING' AND j.available_at<=now() AND (j.lease_until IS NULL OR j.lease_until<=now())
   ORDER BY j.available_at,j.checkout_id FOR UPDATE SKIP LOCKED LIMIT 1;
 IF selected_id IS NULL THEN RETURN; END IF;
 UPDATE billing_private.recovery_jobs j SET claim_id=p_claim,lease_until=now()+interval '2 minutes',attempts=j.attempts+1,updated_at=now() WHERE j.checkout_id=selected_id;
 RETURN QUERY SELECT c.id,c.psychologist_id,p_claim FROM billing_private.checkouts c WHERE c.id=selected_id;
END $$;

CREATE FUNCTION billing_api.finish_checkout_recovery(p_id uuid,p_claim uuid,p_success boolean,p_code text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j billing_private.recovery_jobs%ROWTYPE; result text;
BEGIN
 SELECT * INTO j FROM billing_private.recovery_jobs WHERE checkout_id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS NULL OR j.lease_until IS NULL OR j.status<>'PENDING' OR j.claim_id IS DISTINCT FROM p_claim OR j.lease_until<=now() THEN RETURN 'SKIPPED'; END IF;
 IF p_success IS NULL OR (NOT p_success AND (p_code IS NULL OR p_code NOT IN ('RECONCILIATION_REQUIRED','PROVIDER_UNAVAILABLE','INTERNAL_RETRY'))) THEN RAISE EXCEPTION 'invalid outcome' USING ERRCODE='23514'; END IF;
 result:=CASE WHEN p_success THEN 'DONE' WHEN j.attempts>=6 OR j.expires_at<=now() THEN 'REVIEW' ELSE 'PENDING' END;
 UPDATE billing_private.recovery_jobs SET status=result,claim_id=NULL,lease_until=NULL,updated_at=now(),
   last_code=CASE WHEN p_success THEN NULL ELSE p_code END,
   available_at=now()+CASE j.attempts WHEN 1 THEN interval '2 minutes' WHEN 2 THEN interval '5 minutes' WHEN 3 THEN interval '15 minutes' WHEN 4 THEN interval '1 hour' ELSE interval '4 hours' END
   WHERE checkout_id=p_id;
 IF result='REVIEW' THEN
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
     SELECT NULL::uuid,'CHECKOUT_RECOVERY_REVIEW','checkout',id FROM billing_private.checkouts WHERE id=p_id;
 END IF;
 RETURN result;
END $$;

CREATE FUNCTION billing_api.own_checkout_recovery(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('status',j.status,'attempts',j.attempts,'nextAttemptAt',CASE WHEN j.status='PENDING' THEN greatest(j.available_at,COALESCE(j.lease_until,j.available_at)) ELSE NULL END,'expiresAt',j.expires_at,'lastCode',j.last_code)
 FROM billing_private.recovery_jobs j JOIN billing_private.checkouts c ON c.id=j.checkout_id
 WHERE c.id=p_id AND c.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
REVOKE ALL ON FUNCTION billing_private.queue_checkout_recovery(),billing_api.claim_checkout_recovery(uuid),billing_api.finish_checkout_recovery(uuid,uuid,boolean,text),billing_api.own_checkout_recovery(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.claim_checkout_recovery(uuid),billing_api.finish_checkout_recovery(uuid,uuid,boolean,text),billing_api.own_checkout_recovery(uuid) TO acolira_app;
