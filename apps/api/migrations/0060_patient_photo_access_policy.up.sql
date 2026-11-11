-- 0060: a foto do paciente segue a mesma política das demais leituras de dados
-- do paciente pela psicóloga (app.can_access_patient: vínculo ativo + acesso
-- profissional vigente). O paciente continua lendo a própria foto sempre.
-- Expiração de assinatura suspende o acesso, não revoga o vínculo.
CREATE OR REPLACE FUNCTION care_api.read_patient_photo(p_patient uuid)
RETURNS TABLE(image_bytes bytea, version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.image_bytes,p.version FROM care_private.patient_photos p
 WHERE p.patient_id=p_patient
  AND (
   (app.is_active_actor('PATIENT') AND p_patient=app.current_user_id())
   OR
   (app.is_active_actor('PSYCHOLOGIST') AND app.can_access_patient(p_patient) AND EXISTS(
     SELECT 1 FROM app.psychologist_patient_relationships r
     JOIN app.users u ON u.id=r.patient_id AND u.role='PATIENT' AND u.status='ACTIVE'
     WHERE r.psychologist_id=app.current_user_id()
       AND r.patient_id=p_patient AND r.status='ACTIVE'
   ))
  )
$$;

CREATE OR REPLACE FUNCTION care_api.visible_patient_photo_ids()
RETURNS TABLE(patient_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.patient_id FROM care_private.patient_photos p
 JOIN app.psychologist_patient_relationships r ON r.patient_id=p.patient_id
 JOIN app.users u ON u.id=p.patient_id AND u.role='PATIENT' AND u.status='ACTIVE'
 WHERE app.is_active_actor('PSYCHOLOGIST')
   AND r.psychologist_id=app.current_user_id() AND r.status='ACTIVE'
   AND app.can_access_patient(p.patient_id)
$$;

REVOKE ALL ON FUNCTION care_api.read_patient_photo(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.visible_patient_photo_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.read_patient_photo(uuid) TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.visible_patient_photo_ids() TO acolira_app;
