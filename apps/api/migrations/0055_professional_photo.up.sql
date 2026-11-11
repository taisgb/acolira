-- Private professional profile photo, separate from the plan-controlled space logo.
CREATE TABLE care_private.professional_photos (
 professional_id uuid PRIMARY KEY REFERENCES app.psychologist_profiles(user_id) ON DELETE CASCADE,
 image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 12 AND 131072),
 version bigint NOT NULL DEFAULT 1 CHECK (version>0),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT professional_photo_webp CHECK (
  substring(image_bytes FROM 1 FOR 4)=decode('52494646','hex')
  AND substring(image_bytes FROM 9 FOR 4)=decode('57454250','hex'))
);
ALTER TABLE care_private.professional_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.professional_photos FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.professional_photos TO acolira_migrator USING (true) WITH CHECK (true);
-- acolira_app cannot directly read/write the table.

CREATE FUNCTION care_api.set_own_professional_photo(p_image bytea)
RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE new_version bigint;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF p_image IS NULL OR octet_length(p_image) NOT BETWEEN 12 AND 131072
  OR substring(p_image FROM 1 FOR 4)<>decode('52494646','hex')
  OR substring(p_image FROM 9 FOR 4)<>decode('57454250','hex') THEN
   RAISE EXCEPTION 'Invalid image' USING ERRCODE='22023';
 END IF;
 INSERT INTO care_private.professional_photos AS existing(professional_id,image_bytes)
  SELECT user_id,p_image FROM app.psychologist_profiles WHERE user_id=app.current_user_id()
 ON CONFLICT(professional_id) DO UPDATE SET
  image_bytes=EXCLUDED.image_bytes,updated_at=clock_timestamp(),version=existing.version+1
 RETURNING version INTO new_version;
 IF new_version IS NULL THEN RAISE EXCEPTION 'Profile unavailable' USING ERRCODE='42501'; END IF;
 RETURN new_version;
END $$;

CREATE FUNCTION care_api.clear_own_professional_photo()
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 DELETE FROM care_private.professional_photos WHERE professional_id=app.current_user_id();
 RETURN true;
END $$;

CREATE FUNCTION care_api.own_professional_photo_status()
RETURNS TABLE(available boolean,version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM care_private.professional_photos p WHERE p.professional_id=app.current_user_id()),
  COALESCE((SELECT version FROM care_private.professional_photos p WHERE p.professional_id=app.current_user_id()),0)::bigint
 WHERE app.is_active_actor('PSYCHOLOGIST')
$$;

CREATE FUNCTION care_api.read_own_professional_photo()
RETURNS TABLE(image_bytes bytea,version bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT p.image_bytes,p.version FROM care_private.professional_photos p
 WHERE app.is_active_actor('PSYCHOLOGIST') AND p.professional_id=app.current_user_id()
$$;

REVOKE ALL ON FUNCTION care_api.set_own_professional_photo(bytea) FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.clear_own_professional_photo() FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.own_professional_photo_status() FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.read_own_professional_photo() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.set_own_professional_photo(bytea) TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.clear_own_professional_photo() TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.own_professional_photo_status() TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.read_own_professional_photo() TO acolira_app;
