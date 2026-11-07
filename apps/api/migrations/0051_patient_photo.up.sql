-- Patient photo, stored as a small sanitized WebP in the private database schema.
-- Photo is not part of the professional public identity and does not require a paid plan.
CREATE TABLE care_private.patient_photos (
  patient_id uuid PRIMARY KEY REFERENCES app.patient_profiles(user_id),
  image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 12 AND 131072),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT patient_photo_webp CHECK (
    substring(image_bytes FROM 1 FOR 4) = decode('52494646','hex')
    AND substring(image_bytes FROM 9 FOR 4) = decode('57454250','hex')
  )
);
ALTER TABLE care_private.patient_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.patient_photos FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.patient_photos
  TO acolira_migrator USING (true) WITH CHECK (true);
-- No direct SELECT/INSERT/UPDATE/DELETE grants to acolira_app.

-- A patient may replace only their own image.
CREATE FUNCTION care_api.set_own_patient_photo(p_image bytea)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE new_version bigint;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF p_image IS NULL OR octet_length(p_image) NOT BETWEEN 12 AND 131072
    OR substring(p_image FROM 1 FOR 4) <> decode('52494646','hex')
    OR substring(p_image FROM 9 FOR 4) <> decode('57454250','hex') THEN
   RAISE EXCEPTION 'Invalid image' USING ERRCODE='22023';
 END IF;
 INSERT INTO care_private.patient_photos AS existing(patient_id,image_bytes)
   SELECT user_id,p_image FROM app.patient_profiles
   WHERE user_id=app.current_user_id()
 ON CONFLICT(patient_id) DO UPDATE SET
   image_bytes=EXCLUDED.image_bytes,
   updated_at=clock_timestamp(),
   version=existing.version+1
 RETURNING version INTO new_version;
 IF new_version IS NULL THEN RAISE EXCEPTION 'Profile unavailable' USING ERRCODE='42501'; END IF;
 RETURN new_version;
END $$;

CREATE FUNCTION care_api.clear_own_patient_photo()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN
   RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 DELETE FROM care_private.patient_photos WHERE patient_id=app.current_user_id();
 RETURN true;
END $$;

CREATE FUNCTION care_api.own_patient_photo_status()
RETURNS TABLE(available boolean, version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS (
    SELECT 1 FROM care_private.patient_photos p
    WHERE p.patient_id=app.current_user_id()
  ), COALESCE((
    SELECT version FROM care_private.patient_photos p
    WHERE p.patient_id=app.current_user_id()
  ),0)::bigint
  WHERE app.is_active_actor('PATIENT')
$$;

-- A professional can only retrieve photos for their ACTIVE patient links.
-- Returning no row both for missing photos and unauthorized access prevents enumeration.
CREATE FUNCTION care_api.read_patient_photo(p_patient uuid)
RETURNS TABLE(image_bytes bytea, version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.image_bytes,p.version FROM care_private.patient_photos p
 WHERE p.patient_id=p_patient
  AND (
   (app.is_active_actor('PATIENT') AND p_patient=app.current_user_id())
   OR
   (app.is_active_actor('PSYCHOLOGIST') AND EXISTS(
     SELECT 1 FROM app.psychologist_patient_relationships r
     JOIN app.users u ON u.id=r.patient_id AND u.role='PATIENT' AND u.status='ACTIVE'
     WHERE r.psychologist_id=app.current_user_id()
       AND r.patient_id=p_patient AND r.status='ACTIVE'
   ))
  )
$$;

CREATE FUNCTION care_api.visible_patient_photo_ids()
RETURNS TABLE(patient_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.patient_id FROM care_private.patient_photos p
 JOIN app.psychologist_patient_relationships r ON r.patient_id=p.patient_id
 JOIN app.users u ON u.id=p.patient_id AND u.role='PATIENT' AND u.status='ACTIVE'
 WHERE app.is_active_actor('PSYCHOLOGIST')
   AND r.psychologist_id=app.current_user_id() AND r.status='ACTIVE'
$$;

REVOKE ALL ON FUNCTION care_api.set_own_patient_photo(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.clear_own_patient_photo() FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.own_patient_photo_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.read_patient_photo(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.visible_patient_photo_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.set_own_patient_photo(bytea) TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.clear_own_patient_photo() TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.own_patient_photo_status() TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.read_patient_photo(uuid) TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.visible_patient_photo_ids() TO acolira_app;
