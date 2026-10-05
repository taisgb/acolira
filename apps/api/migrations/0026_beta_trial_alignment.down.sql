-- Reviewed rollback only. Refuse to erase the BETA commercial state while any
-- subscription still uses it.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM app.subscriptions WHERE status='BETA' OR plan_id=(SELECT id FROM app.plans WHERE code='BETA')) THEN
   RAISE EXCEPTION 'BETA subscriptions exist; end/migrate them before rollback';
 END IF;
END $$;

DROP FUNCTION admin_api.end_beta();
DROP FUNCTION admin_api.set_beta(uuid,boolean);

-- Restore prior overview shape.
CREATE OR REPLACE FUNCTION admin_api.overview() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT jsonb_build_object('patients',(SELECT count(*) FROM app.users WHERE role='PATIENT'),
 'psychologists',(SELECT count(*) FROM app.users WHERE role='PSYCHOLOGIST'),
 'activeRelationships',(SELECT count(*) FROM app.psychologist_patient_relationships WHERE status='ACTIVE'),
 'currentTrials',(SELECT count(*) FROM app.subscriptions WHERE status='TRIALING' AND trial_ends_at>now()),
 'guestSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='GUEST'),
 'activePaidSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'contractedMrrCents',(SELECT COALESCE(round(sum(CASE WHEN billing_cycle='ANNUAL' THEN amount::numeric/12 ELSE amount END)),0) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'currency','BRL') INTO result;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_OVERVIEW_READ','administration');
 RETURN result;
END $$;

DELETE FROM app.plan_prices WHERE plan_id=(SELECT id FROM app.plans WHERE code='BETA');
DELETE FROM app.plan_features WHERE plan_id=(SELECT id FROM app.plans WHERE code='BETA');
DELETE FROM app.plans WHERE code='BETA';

ALTER TABLE app.subscriptions DROP CONSTRAINT subscriptions_beta_free_check;
ALTER TABLE app.subscriptions DROP CONSTRAINT subscriptions_status_check;
ALTER TABLE app.subscriptions ADD CONSTRAINT subscriptions_status_check CHECK(status IN ('TRIALING','ACTIVE','PAST_DUE','CANCELED','EXPIRED','SUSPENDED','GUEST'));
ALTER TABLE app.plans DROP CONSTRAINT plans_beta_kind_check;
ALTER TABLE app.plans DROP CONSTRAINT plans_kind_check;
ALTER TABLE app.plans ADD CONSTRAINT plans_kind_check CHECK(kind IN ('TRIAL','PAID','GUEST'));

-- Restore the previous Trial feature matrix for a faithful local rollback.
UPDATE app.plan_features f SET enabled = CASE
 WHEN f.feature IN ('EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','SELF_GUIDED_TOOLS') THEN true
 WHEN f.feature IN ('AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS') THEN true
 ELSE false
END
WHERE f.plan_id=(SELECT id FROM app.plans WHERE code='TRIAL');

CREATE OR REPLACE FUNCTION billing_private.valid_subscription(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.subscriptions s WHERE s.psychologist_id=p_id AND
   (s.status='GUEST' OR (s.status='TRIALING' AND s.trial_ends_at>now()) OR (s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now())))
$$;

-- Restore the exact pre-0026 billing event semantics for deterministic local
-- rollback/reapply tests. Production deploys should still prefer forward fixes.
CREATE OR REPLACE FUNCTION billing_api.apply_event(p_event text,p_hash text,p_checkout uuid,p_provider_id text,p_state text,p_updated timestamptz,p_payment jsonb,p_customer text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c billing_private.checkouts%ROWTYPE; s app.subscriptions%ROWTYPE; uid uuid; prior_hash text; paid_start timestamptz; paid_end timestamptz; start_at timestamptz; end_at timestamptz; invoice_status text;
BEGIN
 IF p_state NOT IN ('pending','authorized','paused','cancelled') OR p_hash !~ '^[a-f0-9]{64}$' OR length(p_event)>200 OR length(p_provider_id)>100 THEN RAISE EXCEPTION 'invalid event' USING ERRCODE='23514'; END IF;
 SELECT psychologist_id INTO uid FROM billing_private.checkouts WHERE id=p_checkout;
 IF uid IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO c FROM billing_private.checkouts WHERE id=p_checkout FOR UPDATE;
 IF c.provider_subscription_id IS NOT NULL AND c.provider_subscription_id<>p_provider_id THEN RAISE EXCEPTION 'provider mismatch' USING ERRCODE='23514'; END IF;
 SELECT payload_hash INTO prior_hash FROM billing_private.webhook_events WHERE provider='mercadopago' AND provider_event_id=p_event;
 IF prior_hash IS NOT NULL THEN
   IF prior_hash<>p_hash THEN RAISE EXCEPTION 'event conflict' USING ERRCODE='23514'; END IF; RETURN true;
 END IF;
 INSERT INTO billing_private.webhook_events(provider,provider_event_id,event_type,payload_hash) VALUES('mercadopago',p_event,CASE WHEN p_payment IS NULL THEN 'SUBSCRIPTION' ELSE 'PAYMENT' END,p_hash);
 SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=uid;
 IF (c.status='CANCELED' AND (s.current_checkout_id IS DISTINCT FROM c.id OR p_payment IS NULL)) OR s.status='GUEST' THEN
   UPDATE billing_private.webhook_events SET status='IGNORED',processed_at=now() WHERE provider='mercadopago' AND provider_event_id=p_event; RETURN true;
 END IF;
 -- An older subscription snapshot must never undo a newer cancellation/suspension.
 IF c.provider_updated_at IS NOT NULL AND p_updated<c.provider_updated_at THEN
   RAISE EXCEPTION 'stale provider snapshot' USING ERRCODE='40001';
 END IF;
 UPDATE billing_private.checkouts SET provider_subscription_id=p_provider_id,provider_updated_at=p_updated,updated_at=now(),
   status=CASE WHEN p_state='cancelled' OR c.status='CANCELED' THEN 'CANCELED' ELSE 'READY' END WHERE id=c.id;
 IF p_customer IS NOT NULL THEN
   INSERT INTO app.payment_provider_customers VALUES(uid,'mercadopago',p_customer) ON CONFLICT(psychologist_id,provider) DO UPDATE SET provider_customer_id=EXCLUDED.provider_customer_id;
 END IF;
 IF p_payment IS NOT NULL THEN
   IF c.pending_change IS NOT NULL AND (p_payment->>'amount')::integer=(c.pending_change->>'amount')::integer
     AND now()>=(c.pending_change->>'effectiveAt')::timestamptz AND (p_payment->>'periodStart')::timestamptz>=(c.pending_change->>'effectiveAt')::timestamptz-interval '1 day' AND p_payment->>'status'='APPROVED' THEN
     c.plan_id:=(c.pending_change->>'planId')::uuid;c.price_id:=(c.pending_change->>'priceId')::uuid;c.amount:=(c.pending_change->>'amount')::integer;c.billing_cycle:=c.pending_change->>'billingCycle';
     UPDATE billing_private.checkouts SET plan_id=c.plan_id,price_id=c.price_id,amount=c.amount,billing_cycle=c.billing_cycle,pending_change=NULL WHERE id=c.id;
   END IF;
   IF (p_payment->>'amount')::integer<>c.amount OR p_payment->>'currency'<>c.currency OR p_payment->>'status' NOT IN ('APPROVED','REJECTED','REVERSED') THEN RAISE EXCEPTION 'payment mismatch' USING ERRCODE='23514'; END IF;
   start_at:=(p_payment->>'periodStart')::timestamptz;
   IF start_at>now()+interval '5 minutes' THEN RAISE EXCEPTION 'future payment' USING ERRCODE='23514'; END IF;
   end_at:=((start_at AT TIME ZONE 'UTC')+CASE WHEN c.billing_cycle='ANNUAL' THEN interval '12 months' ELSE interval '1 month' END) AT TIME ZONE 'UTC';
   invoice_status:=p_payment->>'status';
   INSERT INTO app.billing_events(psychologist_id,checkout_id,provider,provider_payment_id,status,amount,currency,period_start,period_end,provider_updated_at)
   VALUES(uid,c.id,'mercadopago',p_payment->>'id',invoice_status,c.amount,c.currency,start_at,end_at,(p_payment->>'updatedAt')::timestamptz)
   ON CONFLICT(provider,provider_payment_id) DO UPDATE SET status=EXCLUDED.status,provider_updated_at=EXCLUDED.provider_updated_at
     WHERE billing_events.checkout_id=EXCLUDED.checkout_id AND billing_events.provider_updated_at<EXCLUDED.provider_updated_at;
 END IF;
 SELECT period_start,period_end INTO paid_start,paid_end FROM app.billing_events WHERE checkout_id=c.id AND status='APPROVED' ORDER BY period_end DESC LIMIT 1;
 IF p_state='cancelled' OR c.status='CANCELED' THEN
   UPDATE app.subscriptions SET status='CANCELED',current_period_start=paid_start,current_period_end=paid_end,updated_at=now() WHERE psychologist_id=uid AND current_checkout_id=c.id;
 ELSIF p_state='paused' THEN
   UPDATE app.subscriptions SET status='SUSPENDED',updated_at=now() WHERE psychologist_id=uid AND status<>'TRIALING';
 ELSIF p_state='authorized' AND paid_end>now() THEN
   UPDATE app.subscriptions SET plan_id=c.plan_id,status='ACTIVE',amount=c.amount,currency=c.currency,billing_cycle=c.billing_cycle,
     current_period_start=paid_start,current_period_end=paid_end,current_checkout_id=c.id,updated_at=now() WHERE psychologist_id=uid;
 ELSIF s.status<>'TRIALING' THEN
   UPDATE app.subscriptions SET status='PAST_DUE',updated_at=now() WHERE psychologist_id=uid;
 END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'BILLING_RECONCILED','subscription',s.id);
 UPDATE billing_private.webhook_events SET status='PROCESSED',processed_at=now() WHERE provider='mercadopago' AND provider_event_id=p_event;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION billing_api.apply_event(text,text,uuid,text,text,timestamptz,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.apply_event(text,text,uuid,text,text,timestamptz,jsonb,text) TO acolira_app;
