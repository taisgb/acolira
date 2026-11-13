-- Recuperacao de conta encerrada VOLUNTARIAMENTE em ate 30 dias (decisao de produto Onda 4).
-- Nenhum dado clinico e lido ou alterado. A unica escrita em linhas existentes e o preenchimento
-- de recovery_deadline_at nos encerramentos anteriores (prazo contado do proprio encerramento).

-- 1. Estado do encerramento: prazo e restauracao.
ALTER TABLE auth_private.account_closures ADD COLUMN recovery_deadline_at timestamptz;
ALTER TABLE auth_private.account_closures ADD COLUMN restored_at timestamptz;
UPDATE auth_private.account_closures SET recovery_deadline_at=requested_at+interval '30 days';
ALTER TABLE auth_private.account_closures ALTER COLUMN recovery_deadline_at SET NOT NULL;
ALTER TABLE auth_private.account_closures DROP CONSTRAINT account_closures_status_check;
ALTER TABLE auth_private.account_closures ADD CONSTRAINT account_closures_status_check CHECK(status IN ('DEACTIVATED','RESTORED'));
ALTER TABLE auth_private.account_closures ADD CONSTRAINT account_closures_restoration_check CHECK((status='RESTORED')=(restored_at IS NOT NULL));
ALTER TABLE auth_private.account_closures ADD CONSTRAINT account_closures_deadline_check CHECK(recovery_deadline_at>requested_at);

-- 1b. Impedimento administrativo de reativacao (fonte unica da regra; ativo enquanto released_at IS NULL).
CREATE TABLE auth_private.account_reactivation_holds(
 user_id uuid PRIMARY KEY REFERENCES app.users(id),created_at timestamptz NOT NULL DEFAULT now(),created_by uuid REFERENCES app.users(id),
 released_at timestamptz,released_by uuid REFERENCES app.users(id),origin text NOT NULL CHECK(origin IN ('ADMIN_BLOCK','BACKFILL')),
 CHECK(released_at IS NOT NULL OR released_by IS NULL)
);
ALTER TABLE auth_private.account_reactivation_holds ENABLE ROW LEVEL SECURITY;ALTER TABLE auth_private.account_reactivation_holds FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.account_reactivation_holds TO acolira_migrator USING(true) WITH CHECK(true);
-- Backfill conservador (na duvida, cria o impedimento): (a) ultima acao administrativa de status foi BLOCKED; (b) BLOCKED administrativo
-- a partir do encerramento; (c) estado ambiguo: BLOCKED sem encerramento vigente, ou encerramento com usuario nao BLOCKED.
INSERT INTO auth_private.account_reactivation_holds(user_id,origin)
 SELECT u.id,'BACKFILL' FROM app.users u LEFT JOIN auth_private.account_closures c ON c.user_id=u.id
 WHERE u.role IN ('PATIENT','PSYCHOLOGIST') AND (
  (SELECT a.action FROM app.audit_logs a WHERE a.resource_type='user' AND a.resource_id=u.id AND a.action IN ('ADMIN_ACCOUNT_BLOCKED','ADMIN_ACCOUNT_ACTIVE') ORDER BY a.created_at DESC,a.id DESC LIMIT 1)='ADMIN_ACCOUNT_BLOCKED'
  OR (c.user_id IS NOT NULL AND EXISTS(SELECT 1 FROM app.audit_logs a WHERE a.resource_type='user' AND a.resource_id=u.id AND a.action='ADMIN_ACCOUNT_BLOCKED' AND a.created_at>=c.requested_at))
  OR (u.status='BLOCKED' AND (c.user_id IS NULL OR c.status<>'DEACTIVATED'))
  OR (c.user_id IS NOT NULL AND u.status<>'BLOCKED'));

-- 2. Historico insert-only de cada encerramento e restauracao.
CREATE TABLE auth_private.account_closure_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES app.users(id),
 event text NOT NULL CHECK(event IN ('CLOSED','RESTORED')),occurred_at timestamptz NOT NULL DEFAULT now(),recovery_deadline_at timestamptz,
 CHECK((event='CLOSED')=(recovery_deadline_at IS NOT NULL))
);
CREATE INDEX account_closure_events_user ON auth_private.account_closure_events(user_id,occurred_at);
INSERT INTO auth_private.account_closure_events(user_id,event,occurred_at,recovery_deadline_at)
 SELECT user_id,'CLOSED',requested_at,recovery_deadline_at FROM auth_private.account_closures;
CREATE FUNCTION auth_private.account_closure_events_immutable() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Account closure history is insert-only' USING ERRCODE='23514'; END $$;
CREATE TRIGGER account_closure_events_immutable BEFORE UPDATE OR DELETE ON auth_private.account_closure_events FOR EACH ROW EXECUTE FUNCTION auth_private.account_closure_events_immutable();

-- 3. Pedidos de recuperacao (so o hash do token) e limite por e-mail (hash).
CREATE TABLE auth_private.account_recovery_requests(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid NOT NULL REFERENCES app.users(id),
 cycle_requested_at timestamptz NOT NULL,token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,used_at timestamptz,invalidated_at timestamptz,mail_queued_at timestamptz,
 failed_attempts integer NOT NULL DEFAULT 0 CHECK(failed_attempts>=0),CHECK(expires_at>created_at)
);
CREATE INDEX account_recovery_requests_user ON auth_private.account_recovery_requests(user_id);
CREATE TABLE auth_private.account_recovery_buckets(
 email_hash text PRIMARY KEY CHECK(email_hash ~ '^[a-f0-9]{64}$'),window_started_at timestamptz NOT NULL DEFAULT now(),
 attempts integer NOT NULL DEFAULT 1 CHECK(attempts>=1),last_requested_at timestamptz NOT NULL DEFAULT now()
);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['account_closure_events','account_recovery_requests','account_recovery_buckets'] LOOP
 EXECUTE format('ALTER TABLE auth_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('ALTER TABLE auth_private.%I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('CREATE POLICY migration_owner ON auth_private.%I TO acolira_migrator USING(true) WITH CHECK(true)',t);
END LOOP; END $$;

-- 4. Novos tipos de aviso na fila de e-mails de conta.
ALTER TABLE auth_private.account_outbox DROP CONSTRAINT account_outbox_kind_check;
ALTER TABLE auth_private.account_outbox ADD CONSTRAINT account_outbox_kind_check CHECK(kind IN ('confirm-email-change','email-change-requested','email-changed','account-closed','account-recovery','account-restored','account-restored-password-reset'));

-- 5. Transicoes validas do encerramento (a restauracao so ocorre dentro do prazo).
CREATE FUNCTION auth_private.guard_account_closure_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'Account closure owner is immutable' USING ERRCODE='23514'; END IF;
 IF OLD.status='DEACTIVATED' AND NEW.status='RESTORED' THEN
  IF NEW.restored_at IS NULL OR NEW.requested_at IS DISTINCT FROM OLD.requested_at OR NEW.recovery_deadline_at IS DISTINCT FROM OLD.recovery_deadline_at OR now()>OLD.recovery_deadline_at THEN
   RAISE EXCEPTION 'Account restoration is only allowed within the recovery period' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.status='RESTORED' AND NEW.status='DEACTIVATED' THEN
  IF NEW.restored_at IS NOT NULL OR NEW.requested_at<OLD.restored_at OR NEW.recovery_deadline_at IS DISTINCT FROM NEW.requested_at+interval '30 days' THEN
   RAISE EXCEPTION 'Invalid account closure cycle' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'Account closure cannot be changed' USING ERRCODE='23514';
END $$;
CREATE TRIGGER guard_account_closure_change BEFORE UPDATE ON auth_private.account_closures FOR EACH ROW EXECUTE FUNCTION auth_private.guard_account_closure_change();

-- Somente a restauracao (que muda o encerramento para RESTORED antes) reativa uma conta com encerramento vigente.
CREATE OR REPLACE FUNCTION auth_private.guard_closed_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NEW.status='ACTIVE' AND EXISTS(SELECT 1 FROM auth_private.account_closures WHERE user_id=NEW.id AND status='DEACTIVATED') THEN RAISE EXCEPTION 'Account closure requires reviewed restoration' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;

-- 6. Elegibilidade: devolve o inicio do ciclo de encerramento quando a conta pode ser recuperada, senao NULL.
-- Exclui ADMIN, contas ativas, impedimento administrativo ativo (account_reactivation_holds) e prazo vencido.
CREATE FUNCTION auth_private.account_recovery_cycle(p_user uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT c.requested_at FROM app.users u JOIN auth_private.account_closures c ON c.user_id=u.id
 WHERE u.id=p_user AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.status='BLOCKED' AND c.status='DEACTIVATED' AND now()<=c.recovery_deadline_at
 AND NOT EXISTS(SELECT 1 FROM auth_private.account_reactivation_holds h WHERE h.user_id=u.id AND h.released_at IS NULL)
$$;

-- 7. Encerramento: mesma assinatura e comportamento; grava prazo e permite novo encerramento apos restauracao.
CREATE OR REPLACE FUNCTION auth_api.close_account(p_hash text,p_notice uuid,p_payload jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();r record;touched integer; BEGIN
 FOR r IN SELECT DISTINCT psychologist_id FROM app.psychologist_patient_relationships WHERE patient_id=uid AND status IN ('ACTIVE','PENDING') ORDER BY psychologist_id LOOP PERFORM 1 FROM app.users WHERE id=r.psychologist_id FOR UPDATE; END LOOP;
 IF NOT auth_api.account_guard(p_hash) THEN RETURN 'INVALID_CREDENTIALS'; END IF;
 IF EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=uid AND p.kind='PAID' AND (s.status IN ('ACTIVE','PAST_DUE','SUSPENDED') OR s.current_period_end>now())) OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=uid AND status<>'CANCELED') THEN RETURN 'ACCOUNT_HAS_BILLING_OBLIGATIONS'; END IF;
 INSERT INTO auth_private.account_closures AS ac(user_id,requested_at,recovery_deadline_at) VALUES(uid,now(),now()+interval '30 days')
  ON CONFLICT(user_id) DO UPDATE SET requested_at=EXCLUDED.requested_at,recovery_deadline_at=EXCLUDED.recovery_deadline_at,status='DEACTIVATED',restored_at=NULL WHERE ac.status='RESTORED';
 GET DIAGNOSTICS touched=ROW_COUNT;
 IF touched>0 THEN INSERT INTO auth_private.account_closure_events(user_id,event,occurred_at,recovery_deadline_at) VALUES(uid,'CLOSED',now(),now()+interval '30 days'); END IF;
 UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=greatest(now(),started_at),updated_at=now() WHERE (patient_id=uid OR psychologist_id=uid) AND status IN ('ACTIVE','PENDING');
 UPDATE app.consents SET revoked_at=now() WHERE revoked_at IS NULL AND relationship_id IN(SELECT id FROM app.psychologist_patient_relationships WHERE patient_id=uid OR psychologist_id=uid);
 UPDATE app.invitations SET status='CANCELED' WHERE psychologist_id=uid AND status='PENDING';
 UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 UPDATE app.users SET status='BLOCKED',updated_at=now() WHERE id=uid;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,uid,'account-closed',p_payload,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'ACCOUNT_DEACTIVATED_BY_OWNER','user',uid);RETURN 'DEACTIVATED';
END $$;

-- 7b. set_user_status: mesma assinatura, retorno, comportamento e auditoria da 0007; grava/libera o impedimento na mesma transacao.
CREATE OR REPLACE FUNCTION admin_api.set_user_status(p_user uuid,p_status text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('ACTIVE','BLOCKED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 -- Mesma ordem de travas da recuperacao: usuario primeiro.
 PERFORM 1 FROM app.users WHERE id=p_user AND role IN ('PATIENT','PSYCHOLOGIST') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Administrative identities are managed through the trusted provisioning procedure.
 UPDATE app.users SET status=p_status,updated_at=now() WHERE id=p_user AND role IN ('PATIENT','PSYCHOLOGIST');
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_status='BLOCKED' THEN
  INSERT INTO auth_private.account_reactivation_holds AS h(user_id,created_by,origin) VALUES(p_user,app.current_user_id(),'ADMIN_BLOCK')
   ON CONFLICT(user_id) DO UPDATE SET created_at=now(),created_by=EXCLUDED.created_by,released_at=NULL,released_by=NULL,origin='ADMIN_BLOCK' WHERE h.released_at IS NOT NULL;
 ELSE
  UPDATE auth_private.account_reactivation_holds SET released_at=now(),released_by=app.current_user_id() WHERE user_id=p_user AND released_at IS NULL;
 END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_ACCOUNT_'||p_status,'user',p_user);
 RETURN true;
END $$;

-- 8. Entrega de e-mails de conta: o link de recuperacao so sai enquanto o pedido continua valido.
CREATE OR REPLACE FUNCTION auth_api.prepare_account_mail(p_job uuid,p_claim uuid,p_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.account_outbox%ROWTYPE; BEGIN
 SELECT * INTO job FROM auth_private.account_outbox WHERE id=p_job AND claim_id=p_claim AND status='PENDING' AND lease_until>now() AND expires_at>now() FOR UPDATE;
 IF job.id IS NULL THEN RETURN false; END IF;
 IF job.kind='account-recovery' THEN
  IF EXISTS(SELECT 1 FROM auth_private.account_recovery_requests r WHERE r.user_id=job.user_id AND r.token_hash=p_token AND r.used_at IS NULL AND r.invalidated_at IS NULL AND r.expires_at>now() AND r.cycle_requested_at IS NOT DISTINCT FROM auth_private.account_recovery_cycle(job.user_id)) THEN RETURN true; END IF;
  UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=p_job;RETURN false;
 END IF;
 IF job.kind<>'confirm-email-change' THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM auth_private.email_changes t JOIN app.users u ON u.id=t.user_id JOIN auth_private.credentials c ON c.user_id=u.id WHERE u.id=job.user_id AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email=t.previous_email AND c.password_hash=t.credential_hash AND t.token_hash=p_token AND t.used_at IS NULL AND t.expires_at>now()) THEN RETURN true; END IF;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=p_job;RETURN false;
END $$;

-- 9. Pedido (resposta uniforme: nada e devolvido quando nao ha conta elegivel).
CREATE FUNCTION auth_api.request_account_recovery(p_email text,p_email_hash text,p_token_hash text) RETURNS TABLE(user_id uuid,request_id uuid) LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE b auth_private.account_recovery_buckets%ROWTYPE;inserted text;u app.users%ROWTYPE;cycle timestamptz;rid uuid;
BEGIN
 IF p_email IS NULL OR p_email<>lower(btrim(p_email)) OR p_email_hash IS NULL OR p_email_hash !~ '^[a-f0-9]{64}$' OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN RETURN; END IF;
 INSERT INTO auth_private.account_recovery_buckets(email_hash) VALUES(p_email_hash) ON CONFLICT DO NOTHING RETURNING email_hash INTO inserted;
 SELECT * INTO b FROM auth_private.account_recovery_buckets WHERE email_hash=p_email_hash FOR UPDATE;
 IF inserted IS NULL THEN
  IF b.window_started_at>now()-interval '1 hour' AND b.attempts>=5 THEN RETURN; END IF;
  UPDATE auth_private.account_recovery_buckets SET attempts=CASE WHEN window_started_at<=now()-interval '1 hour' THEN 1 ELSE attempts+1 END,
   window_started_at=CASE WHEN window_started_at<=now()-interval '1 hour' THEN now() ELSE window_started_at END,last_requested_at=now() WHERE email_hash=p_email_hash;
 END IF;
 SELECT * INTO u FROM app.users WHERE email=p_email FOR UPDATE;
 IF u.id IS NULL THEN RETURN; END IF;
 cycle:=auth_private.account_recovery_cycle(u.id);
 IF cycle IS NULL THEN RETURN; END IF;
 UPDATE auth_private.account_recovery_requests SET invalidated_at=now() WHERE account_recovery_requests.user_id=u.id AND used_at IS NULL AND invalidated_at IS NULL;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE account_outbox.user_id=u.id AND kind='account-recovery' AND status='PENDING';
 INSERT INTO auth_private.account_recovery_requests(user_id,cycle_requested_at,token_hash,expires_at) VALUES(u.id,cycle,p_token_hash,now()+interval '30 minutes') RETURNING id INTO rid;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'ACCOUNT_RECOVERY_REQUESTED','user',u.id);
 RETURN QUERY SELECT u.id,rid;
END $$;
CREATE FUNCTION auth_api.queue_account_recovery_mail(p_request uuid,p_job uuid,p_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r auth_private.account_recovery_requests%ROWTYPE;uid uuid;
BEGIN
 -- Mesma ordem de bloqueio de pedido e confirmacao: usuario antes do pedido (evita deadlock com a chave estrangeira do aviso).
 SELECT t.user_id INTO uid FROM auth_private.account_recovery_requests t WHERE t.id=p_request;
 IF uid IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO r FROM auth_private.account_recovery_requests WHERE id=p_request FOR UPDATE;
 IF r.id IS NULL OR p_job IS NULL OR p_payload IS NULL OR r.used_at IS NOT NULL OR r.invalidated_at IS NOT NULL OR r.expires_at<=now() OR r.mail_queued_at IS NOT NULL
  OR r.cycle_requested_at IS DISTINCT FROM auth_private.account_recovery_cycle(r.user_id) THEN RETURN false; END IF;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_job,r.user_id,'account-recovery',p_payload,r.expires_at);
 UPDATE auth_private.account_recovery_requests SET mail_queued_at=now() WHERE id=r.id;
 RETURN true;
END $$;

-- 10. Confirmacao.
CREATE FUNCTION auth_api.account_recovery_target(p_token_hash text) RETURNS TABLE(user_id uuid,email text,password_hash text,locked boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,u.email,c.password_hash,COALESCE(c.locked_until>now(),false) FROM auth_private.account_recovery_requests r JOIN app.users u ON u.id=r.user_id JOIN auth_private.credentials c ON c.user_id=u.id
 WHERE r.token_hash=p_token_hash AND r.used_at IS NULL AND r.invalidated_at IS NULL AND r.expires_at>now() AND r.cycle_requested_at IS NOT DISTINCT FROM auth_private.account_recovery_cycle(u.id)
$$;
CREATE FUNCTION auth_api.record_account_recovery_failure(p_token_hash text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE r auth_private.account_recovery_requests%ROWTYPE;uid uuid;
BEGIN
 SELECT t.user_id INTO uid FROM auth_private.account_recovery_requests t WHERE t.token_hash=p_token_hash;
 IF uid IS NULL THEN RETURN; END IF;
 PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO r FROM auth_private.account_recovery_requests WHERE token_hash=p_token_hash AND used_at IS NULL AND invalidated_at IS NULL AND expires_at>now() FOR UPDATE;
 IF r.id IS NULL THEN RETURN; END IF;
 UPDATE auth_private.account_recovery_requests SET failed_attempts=failed_attempts+1,invalidated_at=CASE WHEN failed_attempts+1>=5 THEN now() ELSE NULL END WHERE id=r.id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(r.user_id,'ACCOUNT_RECOVERY_FAILED','user',r.user_id);
END $$;
-- Exatamente uma das credenciais: p_expected_hash (senha atual ja verificada pelo servico) ou p_new_hash (nova senha).
CREATE FUNCTION auth_api.confirm_account_recovery(p_token_hash text,p_expected_hash text,p_new_hash text,p_notice uuid,p_payload jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid;u app.users%ROWTYPE;r auth_private.account_recovery_requests%ROWTYPE;c auth_private.credentials%ROWTYPE;now_ts timestamptz:=now();
BEGIN
 IF (p_expected_hash IS NULL)=(p_new_hash IS NULL) OR p_notice IS NULL OR p_payload IS NULL THEN RETURN false; END IF;
 SELECT t.user_id INTO uid FROM auth_private.account_recovery_requests t WHERE t.token_hash=p_token_hash;
 IF uid IS NULL THEN RETURN false; END IF;
 SELECT * INTO u FROM app.users WHERE id=uid FOR UPDATE;
 SELECT * INTO r FROM auth_private.account_recovery_requests WHERE token_hash=p_token_hash FOR UPDATE;
 IF u.id IS NULL OR r.id IS NULL OR r.used_at IS NOT NULL OR r.invalidated_at IS NOT NULL OR r.expires_at<=now_ts
  OR r.cycle_requested_at IS DISTINCT FROM auth_private.account_recovery_cycle(uid) THEN RETURN false; END IF;
 SELECT * INTO c FROM auth_private.credentials WHERE user_id=uid FOR UPDATE;
 IF c.user_id IS NULL THEN RETURN false; END IF;
 IF p_expected_hash IS NOT NULL THEN
  IF c.password_hash IS DISTINCT FROM p_expected_hash OR c.locked_until>now_ts THEN RETURN false; END IF;
 ELSE
  UPDATE auth_private.credentials SET password_hash=p_new_hash,failed_attempts=0,locked_until=NULL,updated_at=now_ts WHERE user_id=uid;
 END IF;
 UPDATE auth_private.account_recovery_requests SET used_at=now_ts WHERE id=r.id;
 UPDATE auth_private.account_recovery_requests SET invalidated_at=now_ts WHERE user_id=uid AND used_at IS NULL AND invalidated_at IS NULL;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE user_id=uid AND kind='account-recovery' AND status='PENDING';
 UPDATE auth_private.account_closures SET status='RESTORED',restored_at=now_ts WHERE user_id=uid;
 INSERT INTO auth_private.account_closure_events(user_id,event,occurred_at) VALUES(uid,'RESTORED',now_ts);
 UPDATE app.sessions SET revoked_at=now_ts WHERE user_id=uid AND revoked_at IS NULL;
 UPDATE app.users SET status='ACTIVE',updated_at=now_ts WHERE id=uid;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,uid,CASE WHEN p_new_hash IS NULL THEN 'account-restored' ELSE 'account-restored-password-reset' END,p_payload,now_ts+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'ACCOUNT_RESTORED','user',uid);
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION auth_private.account_closure_events_immutable(),auth_private.guard_account_closure_change(),auth_private.account_recovery_cycle(uuid),
 auth_api.request_account_recovery(text,text,text),auth_api.queue_account_recovery_mail(uuid,uuid,jsonb),auth_api.account_recovery_target(text),
 auth_api.record_account_recovery_failure(text),auth_api.confirm_account_recovery(text,text,text,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.request_account_recovery(text,text,text),auth_api.queue_account_recovery_mail(uuid,uuid,jsonb),auth_api.account_recovery_target(text),
 auth_api.record_account_recovery_failure(text),auth_api.confirm_account_recovery(text,text,text,uuid,jsonb) TO acolira_app;
