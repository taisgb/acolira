-- URL HTTPS cadastrada pela psicóloga do vínculo ativo.
-- Não expõe outros dados do profissional nem exige slug.
CREATE FUNCTION care_api.patient_professional_site_url() RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psych uuid; relation_count integer;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RETURN NULL; END IF;
 SELECT count(*)::integer,
   (array_agg(r.psychologist_id ORDER BY r.started_at DESC,r.id DESC))[1]
 INTO relation_count,psych
 FROM app.psychologist_patient_relationships r
 JOIN app.users u ON u.id=r.psychologist_id
   AND u.role='PSYCHOLOGIST' AND u.status='ACTIVE'
 WHERE r.patient_id=app.current_user_id() AND r.status='ACTIVE';
 IF relation_count<>1 OR psych IS NULL
    OR NOT billing_api.has_feature(psych,'PROFESSIONAL_SPACE') THEN
   RETURN NULL;
 END IF;
 RETURN (
   SELECT p.site_url FROM app.psychologist_profiles p
   WHERE p.user_id=psych AND p.space_enabled
 );
END $$;
REVOKE ALL ON FUNCTION care_api.patient_professional_site_url() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.patient_professional_site_url() TO acolira_app;
