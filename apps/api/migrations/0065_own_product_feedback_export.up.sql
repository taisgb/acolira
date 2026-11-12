-- Direito de acesso (LGPD): o titular exporta os próprios relatos de feedback de produto.
-- Sem parâmetro de usuário: devolve apenas linhas de app.current_user_id() para ator ativo
-- PATIENT ou PSYCHOLOGIST. Não expõe notas de triagem nem auditorias administrativas.
CREATE FUNCTION care_api.export_own_product_feedback()
RETURNS TABLE(id uuid,category text,status text,route text,client_version text,contact_allowed boolean,message_encrypted jsonb,created_at timestamptz,updated_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT f.id,f.category,f.status,f.route,f.client_version,f.contact_allowed,f.message_encrypted,f.created_at,f.updated_at
 FROM app.product_feedback f
 WHERE f.user_id=app.current_user_id()
   AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST'))
 ORDER BY f.created_at,f.id
$$;
REVOKE ALL ON FUNCTION care_api.export_own_product_feedback() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.export_own_product_feedback() TO acolira_app;
