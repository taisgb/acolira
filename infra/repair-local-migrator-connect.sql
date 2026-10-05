-- Execute como administrador do PostgreSQL conectado ao banco acolira.
-- Permissões de provisionamento previstas em infra/bootstrap.sql.
-- Não concede SUPERUSER/BYPASSRLS e não altera a credencial runtime.
GRANT CONNECT, CREATE ON DATABASE acolira TO acolira_migrator;
