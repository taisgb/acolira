-- Reversao da 0073. O que se perde: o historico de encerramentos/restauracoes, os pedidos de recuperacao e seus limites,
-- os avisos pendentes dos novos tipos, o prazo de recuperacao e os encerramentos ja RESTAURADOS (a conta restaurada
-- segue ATIVA, mas sem registro de encerramento, como se nunca tivesse sido encerrada no modelo anterior).
-- Tambem se perdem os impedimentos de reativacao (set_user_status volta a definicao da 0007). Encerramentos vigentes (DEACTIVATED) sao mantidos e voltam ao modelo anterior. Nenhum dado clinico e tocado.
DROP TRIGGER guard_account_closure_change ON auth_private.account_closures;
CREATE OR REPLACE FUNCTION auth_private.guard_closed_account() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NEW.status='ACTIVE' AND EXISTS(SELECT 1 FROM auth_private.account_closures WHERE user_id=NEW.id) THEN RAISE EXCEPTION 'Account closure requires reviewed restoration' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
CREATE OR REPLACE FUNCTION auth_api.close_account(p_hash text,p_notice uuid,p_payload jsonb) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();r record; BEGIN
 -- Lock professionals before relationships, as existing care/billing commands do.
 FOR r IN SELECT DISTINCT psychologist_id FROM app.psychologist_patient_relationships WHERE patient_id=uid AND status IN ('ACTIVE','PENDING') ORDER BY psychologist_id LOOP PERFORM 1 FROM app.users WHERE id=r.psychologist_id FOR UPDATE; END LOOP;
 IF NOT auth_api.account_guard(p_hash) THEN RETURN 'INVALID_CREDENTIALS'; END IF;
 IF EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE s.psychologist_id=uid AND p.kind='PAID' AND (s.status IN ('ACTIVE','PAST_DUE','SUSPENDED') OR s.current_period_end>now())) OR EXISTS(SELECT 1 FROM billing_private.checkouts WHERE psychologist_id=uid AND status<>'CANCELED') THEN RETURN 'ACCOUNT_HAS_BILLING_OBLIGATIONS'; END IF;
 INSERT INTO auth_private.account_closures(user_id) VALUES(uid) ON CONFLICT DO NOTHING;
 UPDATE app.psychologist_patient_relationships SET status='REVOKED',ended_at=greatest(now(),started_at),updated_at=now() WHERE (patient_id=uid OR psychologist_id=uid) AND status IN ('ACTIVE','PENDING');
 UPDATE app.consents SET revoked_at=now() WHERE revoked_at IS NULL AND relationship_id IN(SELECT id FROM app.psychologist_patient_relationships WHERE patient_id=uid OR psychologist_id=uid);
 UPDATE app.invitations SET status='CANCELED' WHERE psychologist_id=uid AND status='PENDING';
 UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE user_id=uid AND used_at IS NULL;
 UPDATE app.sessions SET revoked_at=now() WHERE user_id=uid AND revoked_at IS NULL;
 UPDATE app.users SET status='BLOCKED',updated_at=now() WHERE id=uid;
 INSERT INTO auth_private.account_outbox(id,user_id,kind,payload_encrypted,expires_at) VALUES(p_notice,uid,'account-closed',p_payload,now()+interval '1 day');
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'ACCOUNT_DEACTIVATED_BY_OWNER','user',uid);RETURN 'DEACTIVATED';
END $$;
CREATE OR REPLACE FUNCTION auth_api.prepare_account_mail(p_job uuid,p_claim uuid,p_token text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE job auth_private.account_outbox%ROWTYPE; BEGIN
 SELECT * INTO job FROM auth_private.account_outbox WHERE id=p_job AND claim_id=p_claim AND status='PENDING' AND lease_until>now() AND expires_at>now() FOR UPDATE;
 IF job.id IS NULL THEN RETURN false; END IF;
 IF job.kind<>'confirm-email-change' THEN RETURN true; END IF;
 IF EXISTS(SELECT 1 FROM auth_private.email_changes t JOIN app.users u ON u.id=t.user_id JOIN auth_private.credentials c ON c.user_id=u.id WHERE u.id=job.user_id AND u.status='ACTIVE' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email=t.previous_email AND c.password_hash=t.credential_hash AND t.token_hash=p_token AND t.used_at IS NULL AND t.expires_at>now()) THEN RETURN true; END IF;
 UPDATE auth_private.account_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=p_job;RETURN false;
END $$;
DELETE FROM auth_private.account_outbox WHERE kind IN ('account-recovery','account-restored','account-restored-password-reset');
DELETE FROM auth_private.account_closures WHERE status='RESTORED';
ALTER TABLE auth_private.account_closures DROP CONSTRAINT account_closures_deadline_check,DROP CONSTRAINT account_closures_restoration_check,DROP CONSTRAINT account_closures_status_check;
ALTER TABLE auth_private.account_closures ADD CONSTRAINT account_closures_status_check CHECK(status='DEACTIVATED');
ALTER TABLE auth_private.account_closures DROP COLUMN restored_at,DROP COLUMN recovery_deadline_at;
ALTER TABLE auth_private.account_outbox DROP CONSTRAINT account_outbox_kind_check;
ALTER TABLE auth_private.account_outbox ADD CONSTRAINT account_outbox_kind_check CHECK(kind IN ('confirm-email-change','email-change-requested','email-changed','account-closed'));
CREATE OR REPLACE FUNCTION admin_api.set_user_status(p_user uuid,p_status text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('ACTIVE','BLOCKED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 -- Administrative identities are managed through the trusted provisioning procedure.
 UPDATE app.users SET status=p_status,updated_at=now() WHERE id=p_user AND role IN ('PATIENT','PSYCHOLOGIST');
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_ACCOUNT_'||p_status,'user',p_user);
 RETURN true;
END $$;
DROP FUNCTION auth_api.request_account_recovery(text,text,text),auth_api.queue_account_recovery_mail(uuid,uuid,jsonb),auth_api.account_recovery_target(text),auth_api.record_account_recovery_failure(text),auth_api.confirm_account_recovery(text,text,text,uuid,jsonb);
DROP FUNCTION auth_private.account_recovery_cycle(uuid),auth_private.guard_account_closure_change();
DROP TABLE auth_private.account_reactivation_holds,auth_private.account_recovery_buckets,auth_private.account_recovery_requests,auth_private.account_closure_events;
DROP FUNCTION auth_private.account_closure_events_immutable();
