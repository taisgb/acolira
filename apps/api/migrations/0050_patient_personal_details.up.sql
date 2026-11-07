-- Private patient registration data. Keep display_name/email and invitations untouched.
-- Do not add these fields to app.patient_profiles: runtime has SELECT on that
-- table for active professionals, which would expose optional pronouns.
CREATE TABLE care_private.patient_personal_details (
 user_id uuid PRIMARY KEY REFERENCES app.patient_profiles(user_id) ON DELETE RESTRICT,
 first_name text,
 last_name text,
 pronouns text,
 pronouns_custom text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT patient_first_name_valid CHECK(first_name IS NULL OR (length(first_name) BETWEEN 1 AND 100 AND first_name=btrim(first_name))),
 CONSTRAINT patient_last_name_valid CHECK(last_name IS NULL OR (length(last_name) BETWEEN 1 AND 100 AND last_name=btrim(last_name))),
 CONSTRAINT patient_pronouns_valid CHECK(pronouns IS NULL OR pronouns IN ('SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY')),
 CONSTRAINT patient_pronouns_custom_valid CHECK(pronouns_custom IS NULL OR (length(pronouns_custom) BETWEEN 1 AND 60 AND pronouns_custom=btrim(pronouns_custom))),
 CONSTRAINT patient_pronouns_consistency CHECK(
   (pronouns='OTHER' AND pronouns_custom IS NOT NULL) OR
   (pronouns IS DISTINCT FROM 'OTHER' AND pronouns_custom IS NULL)
 )
);
ALTER TABLE care_private.patient_personal_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.patient_personal_details FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.patient_personal_details TO acolira_migrator USING(true) WITH CHECK(true);

-- A patient can read only their own record. No professional/admin endpoint.
CREATE FUNCTION care_api.read_own_patient_details() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
  'firstName',d.first_name,'lastName',d.last_name,
  'pronouns',d.pronouns,'pronounsCustom',d.pronouns_custom
 ) INTO result
 FROM app.patient_profiles p LEFT JOIN care_private.patient_personal_details d ON d.user_id=p.user_id
 WHERE p.user_id=app.current_user_id();
 RETURN result;
END $$;

CREATE FUNCTION care_api.update_own_patient_details(p_first_name text,p_last_name text,p_pronouns text,p_pronouns_custom text) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 -- Reject invalid input explicitly before attempting the INSERT.
 IF (p_first_name IS NOT NULL AND (length(p_first_name) NOT BETWEEN 1 AND 100 OR p_first_name<>btrim(p_first_name)))
    OR (p_last_name IS NOT NULL AND (length(p_last_name) NOT BETWEEN 1 AND 100 OR p_last_name<>btrim(p_last_name)))
    OR (p_pronouns IS NOT NULL AND p_pronouns NOT IN ('SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY'))
    OR (p_pronouns_custom IS NOT NULL AND (length(p_pronouns_custom) NOT BETWEEN 1 AND 60 OR p_pronouns_custom<>btrim(p_pronouns_custom)))
    OR (COALESCE(p_pronouns='OTHER',false) <> (p_pronouns_custom IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid patient details' USING ERRCODE='22023'; END IF;
 INSERT INTO care_private.patient_personal_details(user_id,first_name,last_name,pronouns,pronouns_custom)
 SELECT p.user_id,p_first_name,p_last_name,p_pronouns,p_pronouns_custom
 FROM app.patient_profiles p WHERE p.user_id=app.current_user_id()
 ON CONFLICT(user_id) DO UPDATE SET
  first_name=excluded.first_name,last_name=excluded.last_name,
  pronouns=excluded.pronouns,pronouns_custom=excluded.pronouns_custom,updated_at=now();
 IF NOT FOUND THEN RAISE EXCEPTION 'Profile not found' USING ERRCODE='42501'; END IF;
 RETURN care_api.read_own_patient_details();
END $$;
REVOKE ALL ON FUNCTION care_api.read_own_patient_details() FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.update_own_patient_details(text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.read_own_patient_details() TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.update_own_patient_details(text,text,text,text) TO acolira_app;
