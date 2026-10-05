-- Run as acolira_migrator; runtime membership never grants migration privileges.
CREATE SCHEMA app AUTHORIZATION acolira_migrator;
REVOKE ALL ON SCHEMA app FROM PUBLIC;
GRANT USAGE ON SCHEMA app TO acolira_app;

CREATE FUNCTION app.current_user_id() RETURNS uuid
LANGUAGE sql STABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app.current_app_role() RETURNS text
LANGUAGE sql STABLE PARALLEL SAFE
SET search_path = pg_catalog
AS $$ SELECT NULLIF(current_setting('app.role', true), '') $$;

REVOKE ALL ON FUNCTION app.current_user_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION app.current_app_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.current_user_id(), app.current_app_role() TO acolira_app;
ALTER DEFAULT PRIVILEGES FOR ROLE acolira_migrator IN SCHEMA app REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE acolira_migrator REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
-- No blanket table grants. Each future migration grants only required operations,
-- enables AND forces RLS, and supplies USING / WITH CHECK policies before exposure.
