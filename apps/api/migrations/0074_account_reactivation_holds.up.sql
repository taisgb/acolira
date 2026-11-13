-- 0074: impedimento administrativo persistente de reativacao de conta (account_reactivation_holds).
-- Tabela gravada/liberada por admin_api.set_user_status (mesma assinatura, retorno e auditoria da 0007); a elegibilidade de
-- account_recovery_cycle passa a depender do impedimento, nao do log de auditoria. Backfill conservador (na duvida, impede).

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


-- 6. Elegibilidade: devolve o inicio do ciclo de encerramento quando a conta pode ser recuperada, senao NULL.
-- Exclui ADMIN, contas ativas, impedimento administrativo ativo (account_reactivation_holds) e prazo vencido.
CREATE OR REPLACE FUNCTION auth_private.account_recovery_cycle(p_user uuid) RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT c.requested_at FROM app.users u JOIN auth_private.account_closures c ON c.user_id=u.id
 WHERE u.id=p_user AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.status='BLOCKED' AND c.status='DEACTIVATED' AND now()<=c.recovery_deadline_at
 AND NOT EXISTS(SELECT 1 FROM auth_private.account_reactivation_holds h WHERE h.user_id=u.id AND h.released_at IS NULL)
$$;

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
