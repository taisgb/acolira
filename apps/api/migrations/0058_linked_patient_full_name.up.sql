-- Expose only the registered name to an authorized, currently linked psychologist.
-- Optional pronouns and the private registration row remain inaccessible to runtime.
CREATE FUNCTION care_api.linked_patient_full_name(p_patient uuid)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT NULLIF(concat_ws(' ', d.first_name, d.last_name), '')
  FROM care_private.patient_personal_details d
  WHERE d.user_id=p_patient
    AND app.is_active_actor('PSYCHOLOGIST')
    AND app.can_access_patient(p_patient)
$$;
REVOKE ALL ON FUNCTION care_api.linked_patient_full_name(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.linked_patient_full_name(uuid) TO acolira_app;
