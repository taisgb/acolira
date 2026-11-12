-- Reverte a 0069: remove a simulação, o trigger, as funções auxiliares, o CHECK e as colunas resolved_at/retention_anchor_at.
-- Nenhum texto de relato é tocado; a listagem volta ao formato da 0063.
DROP FUNCTION admin_api.simulate_product_feedback_retention(integer,integer);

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

DROP TRIGGER product_feedback_resolution ON app.product_feedback;
DROP FUNCTION care_private.product_feedback_resolution();
DROP FUNCTION care_private.product_feedback_purge_due_at(text,timestamptz,timestamptz);
DROP FUNCTION care_private.product_feedback_retention_rule(text);
DROP FUNCTION care_private.product_feedback_retention_days(text);
ALTER TABLE app.product_feedback DROP CONSTRAINT product_feedback_resolved_at_check;
ALTER TABLE app.product_feedback DROP COLUMN resolved_at,DROP COLUMN retention_anchor_at;
