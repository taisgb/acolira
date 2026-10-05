-- Recover only a verified existing checkout; never activate entitlements here.
CREATE FUNCTION billing_api.checkout_by_key(p_key uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(c) FROM billing_private.checkouts c WHERE c.idempotency_key=p_key AND c.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
CREATE FUNCTION billing_api.recover_checkout(p_id uuid,p_provider_id text,p_state text,p_updated timestamptz,p_amount integer,p_currency text,p_cycle text,p_url text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c billing_private.checkouts%ROWTYPE; uid uuid:=app.current_user_id();
BEGIN
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO c FROM billing_private.checkouts WHERE id=p_id AND psychologist_id=uid FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF c.status='CANCELED' THEN RETURN to_jsonb(c); END IF;
 IF p_provider_id IS NULL OR p_provider_id !~ '^[a-zA-Z0-9_-]{1,100}$' OR p_state IS NULL OR p_state NOT IN ('pending','authorized','paused','cancelled')
   OR p_updated IS NULL OR p_amount IS DISTINCT FROM c.amount OR p_currency IS DISTINCT FROM c.currency OR p_cycle IS DISTINCT FROM c.billing_cycle
   OR (c.provider_subscription_id IS NOT NULL AND c.provider_subscription_id<>p_provider_id)
   OR (p_state='pending' AND p_url IS NULL) THEN RAISE EXCEPTION 'checkout mismatch' USING ERRCODE='23514'; END IF;
 IF c.provider_updated_at IS NOT NULL AND p_updated<c.provider_updated_at THEN RAISE EXCEPTION 'stale provider snapshot' USING ERRCODE='40001'; END IF;
 IF c.status=(CASE WHEN p_state='cancelled' THEN 'CANCELED' ELSE 'READY' END) AND c.provider_subscription_id=p_provider_id
    AND c.checkout_url IS NOT DISTINCT FROM p_url AND c.provider_updated_at IS NOT DISTINCT FROM p_updated THEN RETURN to_jsonb(c); END IF;
 UPDATE billing_private.checkouts SET provider_subscription_id=p_provider_id,provider_updated_at=p_updated,
   checkout_url=CASE WHEN p_state='pending' THEN p_url ELSE NULL END,status=CASE WHEN p_state='cancelled' THEN 'CANCELED' ELSE 'READY' END,updated_at=now()
   WHERE id=c.id RETURNING * INTO c;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'CHECKOUT_RECOVERED','checkout',c.id);
 RETURN to_jsonb(c);
END $$;
REVOKE ALL ON FUNCTION billing_api.checkout_by_key(uuid),billing_api.recover_checkout(uuid,text,text,timestamptz,integer,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.checkout_by_key(uuid),billing_api.recover_checkout(uuid,text,text,timestamptz,integer,text,text,text) TO acolira_app;
CREATE OR REPLACE FUNCTION billing_api.finish_checkout(p_id uuid,p_provider_id text,p_url text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 UPDATE billing_private.checkouts SET status=CASE WHEN p_provider_id IS NULL THEN 'UNCERTAIN' ELSE 'READY' END,
   provider_subscription_id=COALESCE(provider_subscription_id,p_provider_id),checkout_url=p_url,updated_at=now()
 WHERE id=p_id AND psychologist_id=app.current_user_id() AND status IN ('CREATING','UNCERTAIN','READY')
   AND (provider_subscription_id IS NULL OR provider_subscription_id=p_provider_id)
   AND (p_provider_id IS NOT NULL OR status IN ('CREATING','UNCERTAIN')); 
END $$;
