-- Staging no Neon: executar UMA vez, com o papel proprietário do projeto (console Neon),
-- conectado ao banco "acolira", depois de infra/bootstrap.sql.
-- Senhas são definidas à parte (\password), nunca neste arquivo.

-- 1) Pré-condição do backup verificado (scripts/verified-backup.ts exige rolsuper OU rolbypassrls
--    no papel dedicado). Um papel só consegue conceder BYPASSRLS se ele mesmo o tiver.
--    Se a consulta abaixo retornar false, o backup verificado está BLOQUEADO neste plano:
--    não contornar desligando RLS ou usando acolira_migrator.
SELECT rolname, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = current_user;

-- 2) Papel dedicado de backup: somente leitura, sem login interativo de aplicação.
CREATE ROLE acolira_backup LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE BYPASSRLS;
GRANT CONNECT ON DATABASE acolira TO acolira_backup;
-- Após as migrations (o migrator é dono dos schemas):
--   psql "$MIGRATION_DATABASE_URL" -f infra/staging/backup-grants.sql

-- 3) Conferência dos papéis de runtime (deve retornar só false nas quatro colunas).
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb
FROM pg_roles WHERE rolname IN ('acolira_app', 'acolira_migrator');
