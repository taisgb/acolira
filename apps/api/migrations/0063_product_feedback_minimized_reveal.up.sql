-- Feedback de produto: listagem administrativa minimizada e revelação excepcional/auditada do texto livre.
-- O texto cifrado pode conter conteúdo clínico: a listagem deixa de selecionar a coluna cifrada e o user_id.

-- Permite registrar, e somente para esta ação, o motivo informado pelo administrador (10–200 caracteres).
ALTER TABLE app.audit_logs DROP CONSTRAINT audit_logs_metadata_safe_check;
ALTER TABLE app.audit_logs ADD CONSTRAINT audit_logs_metadata_safe_check CHECK (
 metadata_safe='{}'::jsonb OR (
 resource_type='tool' AND action IN ('therapeutic_tool_assigned','assignment_cancelled','self_guided_tool_started','self_guided_tool_completed','therapeutic_tool_started','therapeutic_tool_resumed','therapeutic_tool_completed','therapeutic_tool_reused')
 AND jsonb_typeof(metadata_safe)='object'
 AND metadata_safe ?& ARRAY['tool_code','tool_version','timestamp']
 AND (metadata_safe-ARRAY['tool_code','tool_version','timestamp'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'tool_code')='string'
 AND (metadata_safe->>'tool_code') ~ '^(SG|TCC|ACT|DBT|GES|TE)-[0-9]{3}$'
 AND jsonb_typeof(metadata_safe->'tool_version')='string'
 AND (metadata_safe->>'tool_version') ~ '^[0-9]+\.[0-9]+$'
 AND jsonb_typeof(metadata_safe->'timestamp')='string'
 AND length(metadata_safe->>'timestamp')<=40
 ) OR (
 resource_type='product_feedback' AND action='ADMIN_FEEDBACK_REVEALED'
 AND jsonb_typeof(metadata_safe)='object'
 AND (metadata_safe-ARRAY['reason'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reason')='string'
 AND length(metadata_safe->>'reason') BETWEEN 10 AND 200
 ));

-- Mesma assinatura: apenas metadados operacionais; sem texto cifrado e sem user_id.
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
  SELECT id,user_role,category,(message_encrypted IS NOT NULL) AS has_message,route,client_version,contact_allowed,status,created_at,updated_at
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

-- Única via administrativa ao texto cifrado: ADMIN ativo com MFA recente, motivo obrigatório,
-- auditoria na mesma transação (o motivo é gravado; o texto nunca).
CREATE FUNCTION admin_api.reveal_product_feedback(p_id uuid,p_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE reason text:=btrim(p_reason);result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_id IS NULL OR reason IS NULL OR length(reason) NOT BETWEEN 10 AND 200 THEN RAISE EXCEPTION 'invalid reason' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('id',id,'user_id',user_id,'message_encrypted',message_encrypted,'contact_allowed',contact_allowed) INTO result
 FROM app.product_feedback WHERE id=p_id;
 IF result IS NULL THEN RETURN NULL; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe)
 VALUES(app.current_user_id(),'ADMIN_FEEDBACK_REVEALED','product_feedback',p_id,jsonb_build_object('reason',reason));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION admin_api.reveal_product_feedback(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.reveal_product_feedback(uuid,text) TO acolira_app;
