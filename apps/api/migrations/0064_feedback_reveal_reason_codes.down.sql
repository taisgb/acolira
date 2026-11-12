-- Rollback controlado: o formato novo ({reasonCode,justification}) não cabe no constraint da 0063 e é descartado;
-- registros legados {reason} são preservados.
DROP FUNCTION IF EXISTS admin_api.reveal_product_feedback(uuid,text,text);
UPDATE app.audit_logs SET metadata_safe='{}'::jsonb WHERE action='ADMIN_FEEDBACK_REVEALED' AND metadata_safe ? 'reasonCode';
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
