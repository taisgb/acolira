CREATE SCHEMA billing_api AUTHORIZATION acolira_migrator;
CREATE SCHEMA billing_private AUTHORIZATION acolira_migrator;
REVOKE ALL ON SCHEMA billing_api,billing_private FROM PUBLIC;
GRANT USAGE ON SCHEMA billing_api TO acolira_app;

CREATE TABLE app.plans (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), code text UNIQUE NOT NULL CHECK(code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 100), kind text NOT NULL CHECK(kind IN ('TRIAL','PAID','GUEST')),
  active boolean NOT NULL DEFAULT false, public boolean NOT NULL DEFAULT false, checkout_enabled boolean NOT NULL DEFAULT false, trial_days integer, patient_limit integer NOT NULL CHECK(patient_limit BETWEEN 1 AND 1000),
  CHECK((code='GUEST')=(kind='GUEST')), CHECK((code='TRIAL')=(kind='TRIAL'))
);
CREATE TABLE app.plan_features (
  plan_id uuid NOT NULL REFERENCES app.plans(id), feature text NOT NULL CHECK(feature IN ('EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS','AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS','PROFESSIONAL_SUBDOMAIN','ADVANCED_REPORTS')),
  enabled boolean NOT NULL DEFAULT false, PRIMARY KEY(plan_id,feature)
);
CREATE TABLE app.plan_prices (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), plan_id uuid NOT NULL REFERENCES app.plans(id),
  billing_cycle text NOT NULL CHECK(billing_cycle IN ('MONTHLY','ANNUAL')), amount integer NOT NULL CHECK(amount BETWEEN 0 AND 100000000),
  currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'), active boolean NOT NULL DEFAULT false,
  UNIQUE(plan_id,billing_cycle)
);
CREATE FUNCTION billing_private.seed_catalog() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app.plans(id,code,name,kind,active,public,checkout_enabled,trial_days,patient_limit) VALUES
 ('01996c00-0000-7000-8000-000000000101','TRIAL','Teste','TRIAL',true,true,false,30,4),
 ('01996c00-0000-7000-8000-000000000102','GUEST','Convidado','GUEST',true,false,false,NULL,4),
 ('01996c00-0000-7000-8000-000000000103','ESSENTIAL','Essencial','PAID',true,true,true,NULL,10),
 ('01996c00-0000-7000-8000-000000000104','PROFESSIONAL','Profissional','PAID',true,true,true,NULL,30),
 ('01996c00-0000-7000-8000-000000000105','ADVANCED','Avançado','PAID',true,true,true,NULL,60)
 ON CONFLICT(code) DO NOTHING;
 INSERT INTO app.plan_prices(id,plan_id,billing_cycle,amount,currency,active)
 SELECT ('01996c00-0000-7000-8000-'||lpad((201+((v.n-1)*2)+c.n)::text,12,'0'))::uuid,p.id,c.cycle,
 CASE WHEN c.n=0 THEN v.monthly ELSE v.annual END,'BRL',p.kind='PAID'
 FROM (VALUES(1,'TRIAL',0,0),(2,'GUEST',0,0),(3,'ESSENTIAL',4990,49900),(4,'PROFESSIONAL',8990,89900),(5,'ADVANCED',14990,149900)) v(n,code,monthly,annual)
 JOIN app.plans p ON p.code=v.code CROSS JOIN (VALUES(0,'MONTHLY'),(1,'ANNUAL')) c(n,cycle)
 ON CONFLICT(plan_id,billing_cycle) DO NOTHING;
 INSERT INTO app.plan_features(plan_id,feature,enabled)
 SELECT p.id,f.feature,CASE WHEN f.feature IN ('EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS') THEN true
 WHEN f.feature IN ('AUDIO_SESSION_ITEMS','ADVANCED_ANALYTICS','PDF_REPORTS') THEN p.code IN ('TRIAL','PROFESSIONAL','ADVANCED')
 WHEN f.feature='PROFESSIONAL_SUBDOMAIN' THEN p.code='ADVANCED' ELSE false END
 FROM app.plans p CROSS JOIN (VALUES('EMOTIONAL_RECORDS'),('EMOTIONAL_HISTORY'),('TEXT_SESSION_ITEMS'),('AUDIO_SESSION_ITEMS'),('ADVANCED_ANALYTICS'),('PDF_REPORTS'),('PROFESSIONAL_SUBDOMAIN'),('ADVANCED_REPORTS')) f(feature)
 ON CONFLICT(plan_id,feature) DO NOTHING;
END $$;
SELECT billing_private.seed_catalog();

CREATE TABLE app.subscriptions (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), psychologist_id uuid NOT NULL UNIQUE REFERENCES app.psychologist_profiles(user_id),
  plan_id uuid NOT NULL REFERENCES app.plans(id), status text NOT NULL CHECK(status IN ('TRIALING','ACTIVE','PAST_DUE','CANCELED','EXPIRED','SUSPENDED','GUEST')),
  trial_started_at timestamptz NOT NULL, trial_ends_at timestamptz NOT NULL CHECK(trial_ends_at>trial_started_at),
  current_period_start timestamptz, current_period_end timestamptz, billing_cycle text CHECK(billing_cycle IN ('MONTHLY','ANNUAL')),
  amount integer NOT NULL DEFAULT 0 CHECK(amount>=0), currency text NOT NULL DEFAULT 'BRL' CHECK(currency='BRL'),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK((current_period_start IS NULL AND current_period_end IS NULL) OR (current_period_start IS NOT NULL AND current_period_end IS NOT NULL AND current_period_end>current_period_start)),
  CHECK(status<>'ACTIVE' OR (current_period_end IS NOT NULL AND billing_cycle IS NOT NULL AND amount>0)),
  CHECK(status<>'GUEST' OR (current_period_end IS NULL AND amount=0 AND billing_cycle IS NULL))
);
UPDATE app.psychologist_profiles SET trial_ends_at=trial_started_at+interval '720 hours',patient_limit=4 WHERE trial_started_at IS NOT NULL;
INSERT INTO app.subscriptions(id,psychologist_id,plan_id,status,trial_started_at,trial_ends_at)
  SELECT user_id,user_id,'01996c00-0000-7000-8000-000000000101','TRIALING',trial_started_at,trial_ends_at
  FROM app.psychologist_profiles WHERE trial_started_at IS NOT NULL;
CREATE TABLE billing_private.checkouts (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), psychologist_id uuid NOT NULL REFERENCES app.subscriptions(psychologist_id),
  idempotency_key uuid NOT NULL, price_id uuid NOT NULL REFERENCES app.plan_prices(id), plan_id uuid NOT NULL REFERENCES app.plans(id),
  amount integer NOT NULL CHECK(amount>0), currency text NOT NULL CHECK(currency='BRL'), billing_cycle text NOT NULL CHECK(billing_cycle IN ('MONTHLY','ANNUAL')),
  status text NOT NULL DEFAULT 'CREATING' CHECK(status IN ('CREATING','READY','UNCERTAIN','CANCELED')),
  provider text NOT NULL CHECK(provider='mercadopago'), provider_subscription_id text UNIQUE,
  checkout_url text, provider_updated_at timestamptz, replaces_checkout_id uuid REFERENCES billing_private.checkouts(id), pending_change jsonb,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(psychologist_id,idempotency_key)
);
CREATE UNIQUE INDEX checkout_one_creating ON billing_private.checkouts(psychologist_id) WHERE status IN ('CREATING','UNCERTAIN');
ALTER TABLE app.subscriptions ADD COLUMN current_checkout_id uuid REFERENCES billing_private.checkouts(id);
CREATE TABLE app.payment_provider_customers (
  psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id), provider text NOT NULL CHECK(provider='mercadopago'),
  provider_customer_id text NOT NULL, PRIMARY KEY(psychologist_id,provider), UNIQUE(provider,provider_customer_id)
);
CREATE TABLE billing_private.webhook_events (
  provider text NOT NULL CHECK(provider='mercadopago'), provider_event_id text NOT NULL,
  event_type text NOT NULL, payload_hash text NOT NULL CHECK(payload_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'RECEIVED' CHECK(status IN ('RECEIVED','PROCESSED','IGNORED')),
  received_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz, PRIMARY KEY(provider,provider_event_id)
);
CREATE TABLE app.billing_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
  checkout_id uuid NOT NULL REFERENCES billing_private.checkouts(id), provider text NOT NULL CHECK(provider='mercadopago'),
  provider_payment_id text NOT NULL, status text NOT NULL CHECK(status IN ('APPROVED','REJECTED','REVERSED')),
  amount integer NOT NULL CHECK(amount>0), currency text NOT NULL CHECK(currency='BRL'),
  period_start timestamptz NOT NULL, period_end timestamptz NOT NULL CHECK(period_end>period_start),
  provider_updated_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(provider,provider_payment_id)
);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['app.plans','app.plan_features','app.plan_prices','app.subscriptions','app.payment_provider_customers','app.billing_events','billing_private.checkouts','billing_private.webhook_events'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',t); EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('CREATE POLICY migration_owner ON %s TO acolira_migrator USING(true) WITH CHECK(true)',t);
  END LOOP;
END $$;
CREATE POLICY plan_catalog ON app.plans FOR SELECT TO acolira_app USING(app.is_active_actor('PSYCHOLOGIST') AND
  ((active AND public) OR EXISTS(SELECT 1 FROM app.subscriptions s WHERE s.psychologist_id=app.current_user_id() AND s.plan_id=plans.id)));
CREATE POLICY plan_features_read ON app.plan_features FOR SELECT TO acolira_app USING(EXISTS(SELECT 1 FROM app.plans p WHERE p.id=plan_id));
CREATE POLICY plan_price_read ON app.plan_prices FOR SELECT TO acolira_app USING(active AND EXISTS(SELECT 1 FROM app.plans p WHERE p.id=plan_id AND p.active AND p.public AND p.checkout_enabled AND p.kind='PAID'));
CREATE POLICY subscription_owner ON app.subscriptions FOR SELECT TO acolira_app USING(psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST'));
CREATE POLICY billing_event_owner ON app.billing_events FOR SELECT TO acolira_app USING(psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST'));
GRANT SELECT ON app.plans,app.plan_features,app.plan_prices,app.subscriptions,app.billing_events TO acolira_app;

CREATE FUNCTION billing_private.valid_subscription(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.subscriptions s WHERE s.psychologist_id=p_id AND
   (s.status='GUEST' OR (s.status='TRIALING' AND s.trial_ends_at>now()) OR (s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now())))
$$;
CREATE OR REPLACE FUNCTION app.psychologist_has_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.users u JOIN app.subscriptions s ON s.psychologist_id=u.id
   JOIN app.plan_features f ON f.plan_id=s.plan_id AND f.feature='EMOTIONAL_HISTORY' AND f.enabled
   WHERE u.id=p_id AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE' AND u.email_verified_at IS NOT NULL
   AND billing_private.valid_subscription(p_id))
$$;
CREATE FUNCTION billing_private.patient_limit(p_id uuid) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT CASE WHEN s.status='TRIALING' THEN pp.patient_limit ELSE p.patient_limit END
 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id JOIN app.psychologist_profiles pp ON pp.user_id=s.psychologist_id
 WHERE s.psychologist_id=p_id
$$;
CREATE OR REPLACE FUNCTION care_api.ensure_trial(p_days integer,p_limit integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_days<>30 OR p_limit<>4 THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
 UPDATE app.psychologist_profiles p SET trial_started_at=u.created_at,trial_ends_at=u.created_at+interval '720 hours',patient_limit=p_limit
   FROM app.users u WHERE p.user_id=app.current_user_id() AND u.id=p.user_id AND p.trial_started_at IS NULL;
 INSERT INTO app.subscriptions(id,psychologist_id,plan_id,status,trial_started_at,trial_ends_at)
   SELECT user_id,user_id,'01996c00-0000-7000-8000-000000000101','TRIALING',trial_started_at,trial_ends_at
   FROM app.psychologist_profiles WHERE user_id=app.current_user_id() ON CONFLICT(psychologist_id) DO NOTHING;
END $$;
CREATE FUNCTION billing_api.entitlements() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object('EMOTIONAL_HISTORY',app.psychologist_has_access(s.psychologist_id),
   'PATIENT_LIMIT',CASE WHEN billing_private.valid_subscription(s.psychologist_id) THEN billing_private.patient_limit(s.psychologist_id) ELSE 0 END,
   'ADVANCED_ANALYTICS',billing_private.valid_subscription(s.psychologist_id) AND EXISTS(SELECT 1 FROM app.plan_features f WHERE f.plan_id=s.plan_id AND f.feature='ADVANCED_ANALYTICS' AND f.enabled),
   'AUDIO_SESSION_ITEMS',billing_private.valid_subscription(s.psychologist_id) AND EXISTS(SELECT 1 FROM app.plan_features f WHERE f.plan_id=s.plan_id AND f.feature='AUDIO_SESSION_ITEMS' AND f.enabled),
   'PROFESSIONAL_SUBDOMAIN',billing_private.valid_subscription(s.psychologist_id) AND EXISTS(SELECT 1 FROM app.plan_features f WHERE f.plan_id=s.plan_id AND f.feature='PROFESSIONAL_SUBDOMAIN' AND f.enabled))
 FROM app.subscriptions s WHERE s.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
CREATE FUNCTION billing_api.reserve_checkout(p_id uuid,p_key uuid,p_price uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); old billing_private.checkouts%ROWTYPE; price app.plan_prices%ROWTYPE; plan app.plans%ROWTYPE; s app.subscriptions%ROWTYPE;
BEGIN
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
 IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=uid AND email_verified_at IS NOT NULL) THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
 SELECT * INTO old FROM billing_private.checkouts WHERE psychologist_id=uid AND idempotency_key=p_key;
 IF old.id IS NOT NULL THEN
   IF old.price_id<>p_price THEN RETURN jsonb_build_object('code','IDEMPOTENCY_CONFLICT'); END IF;
   RETURN to_jsonb(old)||jsonb_build_object('fresh',false);
 END IF;
 SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=uid;
 IF s.id IS NULL OR s.status IN ('GUEST','SUSPENDED','PAST_DUE') OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=uid AND status<>'CANCELED' AND id IS DISTINCT FROM s.current_checkout_id) THEN RETURN jsonb_build_object('code','CHECKOUT_NOT_ALLOWED'); END IF;
 SELECT * INTO price FROM app.plan_prices WHERE id=p_price AND active;
 SELECT * INTO plan FROM app.plans WHERE id=price.plan_id AND active AND public AND checkout_enabled AND kind='PAID';
 IF plan.id IS NULL THEN RETURN jsonb_build_object('code','PRICE_NOT_AVAILABLE'); END IF;
 IF s.status IN ('ACTIVE','CANCELED') AND s.current_period_end>now() AND plan.patient_limit<=(SELECT patient_limit FROM app.plans WHERE id=s.plan_id) THEN RETURN jsonb_build_object('code','USE_SCHEDULED_PLAN_CHANGE'); END IF;
 INSERT INTO billing_private.checkouts(id,psychologist_id,idempotency_key,price_id,plan_id,amount,currency,billing_cycle,provider)
 VALUES(p_id,uid,p_key,price.id,plan.id,price.amount,price.currency,price.billing_cycle,'mercadopago') RETURNING * INTO old;
 IF s.current_checkout_id IS NOT NULL THEN UPDATE billing_private.checkouts SET replaces_checkout_id=s.current_checkout_id WHERE id=p_id RETURNING * INTO old; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'CHECKOUT_RESERVED','checkout',p_id);
 RETURN to_jsonb(old)||jsonb_build_object('fresh',true);
END $$;
CREATE FUNCTION billing_api.finish_checkout(p_id uuid,p_provider_id text,p_url text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 UPDATE billing_private.checkouts SET status=CASE WHEN p_provider_id IS NULL THEN 'UNCERTAIN' ELSE 'READY' END,
   provider_subscription_id=COALESCE(provider_subscription_id,p_provider_id),checkout_url=p_url,updated_at=now()
 WHERE id=p_id AND psychologist_id=app.current_user_id() AND status IN ('CREATING','UNCERTAIN','READY')
   AND (provider_subscription_id IS NULL OR provider_subscription_id=p_provider_id);
END $$;
CREATE FUNCTION billing_api.own_checkout(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(c) FROM billing_private.checkouts c WHERE c.id=p_id AND c.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
-- Server-only webhook reconciliation lookup. No clinical data, payment credentials or email.
CREATE FUNCTION billing_api.checkout_reference(p_id uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT to_jsonb(c)-'checkout_url'-'idempotency_key' FROM billing_private.checkouts c WHERE c.id=p_id
$$;
CREATE FUNCTION billing_api.cancel_checkout(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();
BEGIN
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
 UPDATE billing_private.checkouts SET status='CANCELED',updated_at=now() WHERE id=p_id AND psychologist_id=uid;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE app.subscriptions SET status='CANCELED',updated_at=now() WHERE psychologist_id=uid AND current_checkout_id=p_id AND status NOT IN ('GUEST','TRIALING');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'SUBSCRIPTION_CANCELED','checkout',p_id);
 RETURN true;
END $$;
CREATE FUNCTION billing_private.assign_guest(p_user uuid,p_revoke boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('ADMIN') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=p_user AND status<>'CANCELED') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 UPDATE app.subscriptions SET plan_id='01996c00-0000-7000-8000-000000000102',status=CASE WHEN p_revoke THEN 'SUSPENDED' ELSE 'GUEST' END,
   amount=0,billing_cycle=NULL,current_period_start=NULL,current_period_end=NULL,updated_at=now() WHERE psychologist_id=p_user;
 IF NOT FOUND THEN RAISE EXCEPTION 'subscription required' USING ERRCODE='23514'; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),CASE WHEN p_revoke THEN 'GUEST_REVOKED' ELSE 'GUEST_ASSIGNED' END,'subscription',p_user);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA billing_api,billing_private FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA billing_api TO acolira_app;

CREATE FUNCTION billing_api.apply_event(p_event text,p_hash text,p_checkout uuid,p_provider_id text,p_state text,p_updated timestamptz,p_payment jsonb,p_customer text) RETURNS boolean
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

CREATE FUNCTION billing_api.schedule_change(p_price uuid,p_key uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s app.subscriptions%ROWTYPE;c billing_private.checkouts%ROWTYPE;r app.plan_prices%ROWTYPE;p app.plans%ROWTYPE;change jsonb;
BEGIN
 PERFORM 1 FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
 SELECT * INTO s FROM app.subscriptions WHERE psychologist_id=app.current_user_id() AND status='ACTIVE' AND current_period_end>now();
 IF s.id IS NULL THEN RETURN jsonb_build_object('code','PLAN_CHANGE_NOT_ALLOWED'); END IF;
 SELECT * INTO c FROM billing_private.checkouts WHERE id=s.current_checkout_id AND status='READY';
 IF c.id IS NULL THEN RETURN jsonb_build_object('code','PLAN_CHANGE_NOT_ALLOWED'); END IF;
 IF c.pending_change IS NOT NULL THEN
   IF c.pending_change->>'key'=p_key::text AND c.pending_change->>'priceId'=p_price::text THEN RETURN to_jsonb(c)||jsonb_build_object('fresh',false); END IF;
   RETURN jsonb_build_object('code','PLAN_CHANGE_PENDING');
 END IF;
 SELECT * INTO r FROM app.plan_prices WHERE id=p_price AND active;
 SELECT * INTO p FROM app.plans WHERE id=r.plan_id AND active AND public AND checkout_enabled AND kind='PAID';
 IF p.id IS NULL OR p.patient_limit>(SELECT patient_limit FROM app.plans WHERE id=s.plan_id) OR r.id=c.price_id OR r.billing_cycle<>c.billing_cycle THEN RETURN jsonb_build_object('code','PLAN_CHANGE_NOT_ALLOWED'); END IF;
 change:=jsonb_build_object('key',p_key,'priceId',r.id,'planId',p.id,'amount',r.amount,'currency',r.currency,'billingCycle',r.billing_cycle,'effectiveAt',s.current_period_end);
 UPDATE billing_private.checkouts SET pending_change=change,updated_at=now() WHERE id=c.id RETURNING * INTO c;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'PLAN_CHANGE_REQUESTED','subscription',s.id);
 RETURN to_jsonb(c)||jsonb_build_object('fresh',true);
END $$;
REVOKE ALL ON FUNCTION billing_api.schedule_change(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.schedule_change(uuid,uuid) TO acolira_app;

CREATE OR REPLACE FUNCTION care_api.create_invitation(p_id uuid,p_email text,p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); lim integer;
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
  IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=uid AND email_verified_at IS NOT NULL) THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF NOT app.psychologist_has_access(uid) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  SELECT billing_private.patient_limit(uid) INTO lim;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=uid AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES(p_id,uid,p_email,p_hash,now()+interval '7 days');
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'INVITATION_CREATED','invitation',p_id);
  RETURN jsonb_build_object('id',p_id);
END $$;

CREATE OR REPLACE FUNCTION care_api.accept_invitation(p_hash text,p_relationship uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inv app.invitations%ROWTYPE; u app.users%ROWTYPE; psych uuid; lim integer;
BEGIN
  SELECT psychologist_id INTO psych FROM app.invitations WHERE token_hash=p_hash;
  IF psych IS NULL OR NOT app.is_active_actor('PATIENT') THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  PERFORM 1 FROM app.users WHERE id=psych FOR UPDATE;
  SELECT * INTO u FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
  IF u.status<>'ACTIVE' OR u.role<>'PATIENT' THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  SELECT * INTO inv FROM app.invitations WHERE token_hash=p_hash FOR UPDATE;
  IF inv.email<>u.email OR inv.status<>'PENDING' THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  IF u.email_verified_at IS NULL THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF inv.expires_at<=now() THEN UPDATE app.invitations SET status='EXPIRED' WHERE id=inv.id; RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  IF NOT app.psychologist_has_access(psych) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  SELECT billing_private.patient_limit(psych) INTO lim;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=psych AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  IF EXISTS(SELECT 1 FROM app.psychologist_patient_relationships WHERE psychologist_id=psych AND patient_id=u.id AND status IN ('PENDING','ACTIVE')) THEN RETURN jsonb_build_object('code','RELATIONSHIP_ALREADY_ACTIVE'); END IF;
  INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES(p_relationship,psych,u.id,'ACTIVE',now(),now());
  UPDATE app.invitations SET status='ACCEPTED',accepted_at=now() WHERE id=inv.id;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'RELATIONSHIP_CREATED','relationship',p_relationship);
  RETURN jsonb_build_object('id',p_relationship);
END $$;

CREATE FUNCTION billing_api.has_feature(p_id uuid,p_feature text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app.psychologist_has_access(p_id) AND EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plan_features f ON f.plan_id=s.plan_id WHERE s.psychologist_id=p_id AND f.feature=p_feature AND f.enabled)
 AND (p_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST') OR app.is_active_actor('PATIENT') AND EXISTS(SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=p_id AND r.patient_id=app.current_user_id() AND r.status='ACTIVE'))
$$;
REVOKE ALL ON FUNCTION billing_api.has_feature(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION billing_api.has_feature(uuid,text) TO acolira_app;
CREATE OR REPLACE FUNCTION billing_api.entitlements() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT COALESCE(jsonb_object_agg(f.feature,billing_api.has_feature(s.psychologist_id,f.feature)),'{}') || jsonb_build_object('PATIENT_LIMIT',CASE WHEN app.psychologist_has_access(app.current_user_id()) THEN billing_private.patient_limit(app.current_user_id()) ELSE 0 END)
 FROM app.subscriptions s JOIN app.plan_features f ON f.plan_id=s.plan_id WHERE s.psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')
$$;
CREATE OR REPLACE FUNCTION care_private.create_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.role='PATIENT' THEN INSERT INTO app.patient_profiles(user_id,created_at) VALUES(NEW.id,NEW.created_at);
 ELSIF NEW.role='PSYCHOLOGIST' THEN
 INSERT INTO app.psychologist_profiles(user_id,created_at,trial_started_at,trial_ends_at,patient_limit) VALUES(NEW.id,NEW.created_at,NEW.created_at,NEW.created_at+interval '720 hours',4);
 INSERT INTO app.subscriptions(id,psychologist_id,plan_id,status,trial_started_at,trial_ends_at) VALUES(NEW.id,NEW.id,'01996c00-0000-7000-8000-000000000101','TRIALING',NEW.created_at,NEW.created_at+interval '720 hours');
 END IF; RETURN NEW;
END $$;

