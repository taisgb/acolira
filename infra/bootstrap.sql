-- Execute ONCE as database administrator in a dedicated database.
-- Assign passwords separately through psql \password or your secret manager.
CREATE ROLE acolira_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE acolira_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON DATABASE acolira FROM PUBLIC;
GRANT CONNECT, CREATE ON DATABASE acolira TO acolira_migrator;
GRANT CONNECT ON DATABASE acolira TO acolira_app;
