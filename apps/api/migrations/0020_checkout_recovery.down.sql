DROP FUNCTION billing_api.checkout_by_key(uuid);
DROP FUNCTION billing_api.recover_checkout(uuid,text,text,timestamptz,integer,text,text,text);
CREATE OR REPLACE FUNCTION billing_api.finish_checkout(p_id uuid,p_provider_id text,p_url text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 UPDATE billing_private.checkouts SET status=CASE WHEN p_provider_id IS NULL THEN 'UNCERTAIN' ELSE 'READY' END,
   provider_subscription_id=COALESCE(provider_subscription_id,p_provider_id),checkout_url=p_url,updated_at=now()
 WHERE id=p_id AND psychologist_id=app.current_user_id() AND status IN ('CREATING','UNCERTAIN','READY')
   AND (provider_subscription_id IS NULL OR provider_subscription_id=p_provider_id);
END $$;
