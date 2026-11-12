-- Retenção do texto livre de feedback de produto — FASE 1 (SIMULAÇÃO, NÃO DESTRUTIVA).
--
-- Regra-alvo (decisão de produto): apagar o TEXTO do relato 90 dias após chegar a RESOLVED/REJECTED,
-- ou 180 dias após a criação SOMENTE para relatos que continuam em NEW. REVIEWING/PLANNED não vencem.
-- Metadados permanecem.
--
-- ESTA MIGRATION NÃO IMPLEMENTA A FASE 2 (EXCLUSÃO): nenhum texto é apagado, anulado ou alterado, não há
-- rotina/worker de expurgo e message_encrypted continua NOT NULL. A função de simulação é STABLE e apenas lê.
-- Pré-requisitos da fase 2: validação jurídica, retenção de backups (meta inicial: 30 dias) e teste de restauração.
--
-- O que a migration cria:
--  * app.product_feedback.resolved_at: preenchida/zerada por trigger BEFORE INSERT OR UPDATE OF status (vale para
--    qualquer caminho de alteração); CHECK exige resolved_at preenchida se e somente se status IN (RESOLVED,REJECTED).
--  * app.product_feedback.retention_anchor_at (NOT NULL DEFAULT now()): data-base do prazo de 180 dias do estado NEW.
--    Em linhas existentes o ADD COLUMN grava o instante da migration (o prazo conta da implantação); em linhas novas
--    é o instante da criação.
--  * care_private.product_feedback_retention_days(): ÚNICO lugar onde 90/180 são definidos.
--  * admin_api.simulate_product_feedback_retention(limit,offset): somente leitura, exige ADMIN com MFA.
--  * admin_api.list_product_feedback: mesma assinatura, agora com resolved_at e purge_due_at (aditivo).
--
-- Único efeito em linhas existentes: resolved_at = now() nos relatos já RESOLVED/REJECTED (updated_at não é
-- confiável como data de resolução). O UPDATE não toca message_encrypted nem updated_at; não existe trigger de
-- updated_at nesta tabela e o trigger novo só dispara em UPDATE OF status (e é criado depois do preenchimento).

ALTER TABLE app.product_feedback
 ADD COLUMN resolved_at timestamptz,
 ADD COLUMN retention_anchor_at timestamptz NOT NULL DEFAULT now();

UPDATE app.product_feedback SET resolved_at=now() WHERE status IN ('RESOLVED','REJECTED') AND resolved_at IS NULL;

ALTER TABLE app.product_feedback ADD CONSTRAINT product_feedback_resolved_at_check
 CHECK ((status IN ('RESOLVED','REJECTED'))=(resolved_at IS NOT NULL));

CREATE FUNCTION care_private.product_feedback_resolution() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status IN ('RESOLVED','REJECTED') THEN
  -- RESOLVED<->REJECTED preserva a data original; vindo de outro estado (ou INSERT) começa agora.
  IF TG_OP='UPDATE' AND OLD.status IN ('RESOLVED','REJECTED') THEN NEW.resolved_at:=COALESCE(OLD.resolved_at,now());
  ELSE NEW.resolved_at:=now(); END IF;
 ELSE
  NEW.resolved_at:=NULL;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION care_private.product_feedback_resolution() FROM PUBLIC;
CREATE TRIGGER product_feedback_resolution BEFORE INSERT OR UPDATE OF status ON app.product_feedback
 FOR EACH ROW EXECUTE FUNCTION care_private.product_feedback_resolution();

-- Prazos de retenção em dias, definidos APENAS aqui (regra RESOLVED_90D e NEW_180D).
CREATE FUNCTION care_private.product_feedback_retention_days(p_rule text) RETURNS integer
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE p_rule WHEN 'RESOLVED_90D' THEN 90 WHEN 'NEW_180D' THEN 180 END
$$;

CREATE FUNCTION care_private.product_feedback_retention_rule(p_status text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN p_status IN ('RESOLVED','REJECTED') THEN 'RESOLVED_90D' WHEN p_status='NEW' THEN 'NEW_180D' ELSE 'NOT_SUBJECT' END
$$;

-- Data prevista de expurgo (NULL quando o relato não está sujeito à retenção). Aritmética em UTC (sem efeito de DST).
CREATE FUNCTION care_private.product_feedback_purge_due_at(p_status text,p_resolved_at timestamptz,p_anchor timestamptz) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT CASE care_private.product_feedback_retention_rule(p_status)
  WHEN 'RESOLVED_90D' THEN ((p_resolved_at AT TIME ZONE 'UTC')+make_interval(days=>care_private.product_feedback_retention_days('RESOLVED_90D'))) AT TIME ZONE 'UTC'
  WHEN 'NEW_180D' THEN ((p_anchor AT TIME ZONE 'UTC')+make_interval(days=>care_private.product_feedback_retention_days('NEW_180D'))) AT TIME ZONE 'UTC'
 END
$$;
REVOKE ALL ON FUNCTION care_private.product_feedback_retention_days(text),care_private.product_feedback_retention_rule(text),care_private.product_feedback_purge_due_at(text,timestamptz,timestamptz) FROM PUBLIC;

-- Mesma assinatura da 0063; campos aditivos resolved_at e purge_due_at. Continua sem texto cifrado e sem user_id.
CREATE OR REPLACE FUNCTION admin_api.list_product_feedback(
 p_status text,
 p_category text,
 p_role text,
 p_limit integer,
 p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid page' USING ERRCODE='22023'; END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('NEW','REVIEWING','PLANNED','RESOLVED','REJECTED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 IF p_category IS NOT NULL AND p_category NOT IN ('BUG','CONFUSING','SUGGESTION','POSITIVE','OTHER') THEN RAISE EXCEPTION 'invalid category' USING ERRCODE='22023'; END IF;
 IF p_role IS NOT NULL AND p_role NOT IN ('PATIENT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'invalid role' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id DESC),'[]'::jsonb) INTO result
 FROM (
  SELECT id,user_role,category,(message_encrypted IS NOT NULL) AS has_message,route,client_version,contact_allowed,status,created_at,updated_at,
   resolved_at,care_private.product_feedback_purge_due_at(status,resolved_at,retention_anchor_at) AS purge_due_at
  FROM app.product_feedback
  WHERE (p_status IS NULL OR status=p_status)
    AND (p_category IS NULL OR category=p_category)
    AND (p_role IS NULL OR user_role=p_role)
  ORDER BY created_at DESC,id DESC
  LIMIT p_limit OFFSET p_offset
 ) q;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type)
 VALUES(app.current_user_id(),'ADMIN_PRODUCT_FEEDBACK_LIST','product_feedback');
 RETURN result;
END $$;

-- Simulação: SOMENTE LEITURA (STABLE — o PostgreSQL recusa qualquer escrita). Sem texto e sem user_id.
-- Devolve {summary,items}; itens ordenados por data prevista (vencidos primeiro), relatos fora da regra por último.
-- Por ser STABLE não grava auditoria (a listagem administrativa já audita o acesso aos metadados).
CREATE FUNCTION admin_api.simulate_product_feedback_retention(p_limit integer,p_offset integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE ref timestamptz:=now();summary jsonb;items jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid page' USING ERRCODE='22023'; END IF;
 WITH base AS (
  SELECT id,status,category,
   care_private.product_feedback_retention_rule(status) AS rule,
   care_private.product_feedback_purge_due_at(status,resolved_at,retention_anchor_at) AS due
  FROM app.product_feedback WHERE message_encrypted IS NOT NULL
 )
 SELECT jsonb_build_object(
  'reference_at',ref,
  'resolved_days',care_private.product_feedback_retention_days('RESOLVED_90D'),
  'new_days',care_private.product_feedback_retention_days('NEW_180D'),
  'total_with_message',count(*),
  'not_subject',count(*) FILTER (WHERE rule='NOT_SUBJECT'),
  'would_purge_now',count(*) FILTER (WHERE due<=ref),
  'would_purge_now_resolved',count(*) FILTER (WHERE rule='RESOLVED_90D' AND due<=ref),
  'would_purge_now_new',count(*) FILTER (WHERE rule='NEW_180D' AND due<=ref),
  'due_next_30_days',count(*) FILTER (WHERE due>ref AND due<=ref+interval '30 days'),
  'due_next_30_days_resolved',count(*) FILTER (WHERE rule='RESOLVED_90D' AND due>ref AND due<=ref+interval '30 days'),
  'due_next_30_days_new',count(*) FILTER (WHERE rule='NEW_180D' AND due>ref AND due<=ref+interval '30 days')
 ) INTO summary FROM base;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.purge_due_at NULLS LAST,q.id),'[]'::jsonb) INTO items
 FROM (
  SELECT id,status,category,rule,due AS purge_due_at,COALESCE(due<=ref,false) AS would_purge_now
  FROM (
   SELECT id,status,category,care_private.product_feedback_retention_rule(status) AS rule,
    care_private.product_feedback_purge_due_at(status,resolved_at,retention_anchor_at) AS due
   FROM app.product_feedback WHERE message_encrypted IS NOT NULL
  ) s
  ORDER BY due NULLS LAST,id
  LIMIT p_limit OFFSET p_offset
 ) q;
 RETURN jsonb_build_object('summary',summary,'items',items);
END $$;
REVOKE ALL ON FUNCTION admin_api.simulate_product_feedback_retention(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.simulate_product_feedback_retention(integer,integer) TO acolira_app;
