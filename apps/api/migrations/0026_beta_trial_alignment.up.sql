-- Product alignment: internal BETA plan + Trial entitlement correction.
-- BETA is internal, free, manually managed, limited to 4 active patients and
-- inherits the current Advanced feature set. Ending BETA migrates to a fresh
-- 30-day Trial without deleting accounts, relationships or patient data.

-- Extend plan kind without relying on generated constraint names.
DO $$
DECLARE constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='kind'
  WHERE c.conrelid='app.plans'::regclass AND c.contype='c'
    AND c.conkey=ARRAY[a.attnum]::smallint[]
  LIMIT 1;
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE app.plans DROP CONSTRAINT %I',constraint_name);
  END IF;
END $$;
ALTER TABLE app.plans ADD CONSTRAINT plans_kind_check CHECK(kind IN ('TRIAL','PAID','GUEST','BETA'));
ALTER TABLE app.plans ADD CONSTRAINT plans_beta_kind_check CHECK((code='BETA')=(kind='BETA'));

-- Extend subscription state for the manually controlled beta lifecycle.
DO $$
DECLARE constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='status'
  WHERE c.conrelid='app.subscriptions'::regclass AND c.contype='c'
    AND c.conkey=ARRAY[a.attnum]::smallint[]
  LIMIT 1;
  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE app.subscriptions DROP CONSTRAINT %I',constraint_name);
  END IF;
END $$;
ALTER TABLE app.subscriptions ADD CONSTRAINT subscriptions_status_check
  CHECK(status IN ('TRIALING','ACTIVE','PAST_DUE','CANCELED','EXPIRED','SUSPENDED','GUEST','BETA'));
ALTER TABLE app.subscriptions ADD CONSTRAINT subscriptions_beta_free_check
  CHECK(status<>'BETA' OR (current_period_start IS NULL AND current_period_end IS NULL AND amount=0 AND billing_cycle IS NULL));

-- Stable internal plan. It never appears in public checkout.
INSERT INTO app.plans(id,code,name,kind,active,public,checkout_enabled,trial_days,patient_limit)
VALUES('01996c00-0000-7000-8000-000000000106','BETA','Beta','BETA',true,false,false,NULL,4)
ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,kind=EXCLUDED.kind,active=true,public=false,checkout_enabled=false,trial_days=NULL,patient_limit=4;

INSERT INTO app.plan_prices(id,plan_id,billing_cycle,amount,currency,active) VALUES
('01996c00-0000-7000-8000-000000000211','01996c00-0000-7000-8000-000000000106','MONTHLY',0,'BRL',false),
('01996c00-0000-7000-8000-000000000212','01996c00-0000-7000-8000-000000000106','ANNUAL',0,'BRL',false)
ON CONFLICT(plan_id,billing_cycle) DO UPDATE SET amount=0,currency='BRL',active=false;

-- BETA mirrors Advanced capabilities but keeps the 4-patient limit above.
INSERT INTO app.plan_features(plan_id,feature,enabled)
SELECT b.id,f.feature,f.enabled
FROM app.plans b
JOIN app.plans a ON a.code='ADVANCED'
JOIN app.plan_features f ON f.plan_id=a.id
WHERE b.code='BETA'
ON CONFLICT(plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;

-- Trial is intentionally basic: emotional tracking, text session items and the
-- five self-guided practices. Premium audio/analytics/PDF/therapeutic library
-- stay off until a plan/entitlement that explicitly enables them.
UPDATE app.plan_features f SET enabled = CASE
  WHEN f.feature IN ('EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','SELF_GUIDED_TOOLS') THEN true
  ELSE false
END
WHERE f.plan_id=(SELECT id FROM app.plans WHERE code='TRIAL');

CREATE OR REPLACE FUNCTION billing_private.valid_subscription(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.subscriptions s WHERE s.psychologist_id=p_id AND
   (s.status IN ('GUEST','BETA') OR (s.status='TRIALING' AND s.trial_ends_at>now()) OR (s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now())))
$$;

-- Preserve Beta access if a hosted checkout is merely pending/paused. A paid
-- approval can still transition BETA -> ACTIVE voluntarily.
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
 IF c.provider_updated_at IS NOT NULL AND p_updated<c.provider_updated_at THEN RAISE EXCEPTION 'stale provider snapshot' USING ERRCODE='40001'; END IF;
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
   UPDATE app.subscriptions SET status='SUSPENDED',updated_at=now() WHERE psychologist_id=uid AND status NOT IN ('TRIALING','BETA');
 ELSIF p_state='authorized' AND paid_end>now() THEN
   UPDATE app.subscriptions SET plan_id=c.plan_id,status='ACTIVE',amount=c.amount,currency=c.currency,billing_cycle=c.billing_cycle,
     current_period_start=paid_start,current_period_end=paid_end,current_checkout_id=c.id,updated_at=now() WHERE psychologist_id=uid;
 ELSIF s.status NOT IN ('TRIALING','BETA') THEN
   UPDATE app.subscriptions SET status='PAST_DUE',updated_at=now() WHERE psychologist_id=uid;
 END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'BILLING_RECONCILED','subscription',s.id);
 UPDATE billing_private.webhook_events SET status='PROCESSED',processed_at=now() WHERE provider='mercadopago' AND provider_event_id=p_event;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION billing_api.apply_event(text,text,uuid,text,text,timestamptz,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.apply_event(text,text,uuid,text,text,timestamptz,jsonb,text) TO acolira_app;

CREATE FUNCTION admin_api.set_beta(p_user uuid,p_enabled boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s app.subscriptions%ROWTYPE; active_count integer;
BEGIN
 PERFORM admin_api.require_admin();
 -- Serialize individual BETA changes with the bulk close operation so an
 -- account cannot enter BETA while the administrator is ending the program.
 PERFORM pg_advisory_xact_lock(22026);
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=p_user FOR UPDATE;
 IF s.id IS NULL THEN RETURN false; END IF;
 IF p_enabled THEN
   IF s.status='BETA' THEN RETURN true; END IF;
   IF s.status='GUEST' OR (s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now()) THEN RETURN false; END IF;
   IF EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=p_user AND status<>'CANCELED') THEN RETURN false; END IF;
   SELECT count(*)::integer INTO active_count FROM app.psychologist_patient_relationships WHERE psychologist_id=p_user AND status='ACTIVE';
   IF active_count>4 THEN RETURN false; END IF;
   UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000106',status='BETA',amount=0,billing_cycle=NULL,
     current_period_start=NULL,current_period_end=NULL,current_checkout_id=NULL,updated_at=now() WHERE psychologist_id=p_user;
   UPDATE app.psychologist_profiles SET patient_limit=4 WHERE user_id=p_user;
   INSERT INTO app.tool_beta_access(psychologist_id,enabled) VALUES(p_user,true)
     ON CONFLICT(psychologist_id) DO UPDATE SET enabled=true,updated_at=now();
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_BETA_ASSIGNED','subscription',p_user);
   RETURN true;
 END IF;
 IF s.status<>'BETA' THEN RETURN false; END IF;
 UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000101',status='TRIALING',trial_started_at=now(),trial_ends_at=now()+interval '30 days',
   amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL,current_checkout_id=NULL,updated_at=now() WHERE psychologist_id=p_user;
 UPDATE app.psychologist_profiles SET trial_started_at=now(),trial_ends_at=now()+interval '30 days',patient_limit=4 WHERE user_id=p_user;
 UPDATE app.tool_beta_access SET enabled=false,updated_at=now() WHERE psychologist_id=p_user;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_BETA_ENDED_TO_TRIAL','subscription',p_user);
 RETURN true;
END $$;

CREATE FUNCTION admin_api.end_beta() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid; migrated integer:=0; started timestamptz;
BEGIN
 PERFORM admin_api.require_admin();
 -- Same lock used by set_beta(): bulk close is atomic with respect to all
 -- BETA admissions/endings and remains idempotent on retries.
 PERFORM pg_advisory_xact_lock(22026);
 started:=now();
 FOR uid IN SELECT psychologist_id FROM app.subscriptions WHERE status='BETA' ORDER BY psychologist_id FOR UPDATE LOOP
   UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000101',status='TRIALING',trial_started_at=started,trial_ends_at=started+interval '30 days',
     amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL,current_checkout_id=NULL,updated_at=started WHERE psychologist_id=uid;
   UPDATE app.psychologist_profiles SET trial_started_at=started,trial_ends_at=started+interval '30 days',patient_limit=4 WHERE user_id=uid;
   UPDATE app.tool_beta_access SET enabled=false,updated_at=started WHERE psychologist_id=uid;
   INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_BETA_ENDED_TO_TRIAL','subscription',uid);
   migrated:=migrated+1;
 END LOOP;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_BETA_ENDED_BULK','administration');
 RETURN migrated;
END $$;

REVOKE ALL ON FUNCTION admin_api.set_beta(uuid,boolean),admin_api.end_beta() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.set_beta(uuid,boolean),admin_api.end_beta() TO acolira_app;

CREATE OR REPLACE FUNCTION admin_api.overview() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT jsonb_build_object('patients',(SELECT count(*) FROM app.users WHERE role='PATIENT'),
 'psychologists',(SELECT count(*) FROM app.users WHERE role='PSYCHOLOGIST'),
 'activeRelationships',(SELECT count(*) FROM app.psychologist_patient_relationships WHERE status='ACTIVE'),
 'currentTrials',(SELECT count(*) FROM app.subscriptions WHERE status='TRIALING' AND trial_ends_at>now()),
 'betaSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='BETA'),
 'guestSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='GUEST'),
 'activePaidSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'contractedMrrCents',(SELECT COALESCE(round(sum(CASE WHEN billing_cycle='ANNUAL' THEN amount::numeric/12 ELSE amount END)),0) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'currency','BRL') INTO result;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_OVERVIEW_READ','administration');
 RETURN result;
END $$;
