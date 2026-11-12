-- Revelação de feedback: motivos predefinidos + justificativa complementar (substitui o motivo livre da 0063).
-- Registros de auditoria já gravados no formato {reason} permanecem válidos e não são reescritos.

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
 AND (
 (
 -- formato legado (0063): registros já gravados permanecem válidos
 metadata_safe ? 'reason'
 AND (metadata_safe-ARRAY['reason'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reason')='string'
 AND length(metadata_safe->>'reason') BETWEEN 10 AND 200
 ) OR (
 metadata_safe ? 'reasonCode'
 AND (metadata_safe-ARRAY['reasonCode','justification'])='{}'::jsonb
 AND jsonb_typeof(metadata_safe->'reasonCode')='string'
 AND (metadata_safe->>'reasonCode') IN ('AUTHOR_SUPPORT','BUG_INVESTIGATION','SECURITY_OR_ABUSE','DATA_SUBJECT_REQUEST','OTHER')
 AND (NOT (metadata_safe ? 'justification') OR (
 jsonb_typeof(metadata_safe->'justification')='string'
 AND length(metadata_safe->>'justification') BETWEEN 10 AND 200))
 AND ((metadata_safe->>'reasonCode')<>'OTHER' OR metadata_safe ? 'justification')
 )
 )
 ));

DROP FUNCTION admin_api.reveal_product_feedback(uuid,text);

-- Única via administrativa ao texto cifrado: ADMIN ativo com MFA recente, motivo predefinido
-- (OTHER exige justificativa de 10-200 caracteres; nos demais é opcional), auditoria na mesma transação.
-- Grava reasonCode e justification; o texto do relato nunca.
CREATE FUNCTION admin_api.reveal_product_feedback(p_id uuid,p_reason_code text,p_justification text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE justification text:=btrim(p_justification);result jsonb;meta jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_id IS NULL OR p_reason_code IS NULL OR p_reason_code NOT IN ('AUTHOR_SUPPORT','BUG_INVESTIGATION','SECURITY_OR_ABUSE','DATA_SUBJECT_REQUEST','OTHER') THEN RAISE EXCEPTION 'invalid reason' USING ERRCODE='22023'; END IF;
 IF p_justification IS NOT NULL AND length(justification) NOT BETWEEN 10 AND 200 THEN RAISE EXCEPTION 'invalid justification' USING ERRCODE='22023'; END IF;
 IF p_reason_code='OTHER' AND justification IS NULL THEN RAISE EXCEPTION 'justification required' USING ERRCODE='22023'; END IF;
 SELECT jsonb_build_object('id',id,'user_id',user_id,'message_encrypted',message_encrypted,'contact_allowed',contact_allowed) INTO result
 FROM app.product_feedback WHERE id=p_id;
 IF result IS NULL THEN RETURN NULL; END IF;
 meta:=jsonb_build_object('reasonCode',p_reason_code);
 IF justification IS NOT NULL THEN meta:=meta||jsonb_build_object('justification',justification); END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id,metadata_safe)
 VALUES(app.current_user_id(),'ADMIN_FEEDBACK_REVEALED','product_feedback',p_id,meta);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION admin_api.reveal_product_feedback(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.reveal_product_feedback(uuid,text,text) TO acolira_app;
