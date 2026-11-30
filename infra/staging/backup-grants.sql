-- Executar como acolira_migrator depois de cada migration que crie schema novo.
-- Leitura total para o papel de backup; nenhuma escrita.
DO $$
DECLARE s text;
BEGIN
  FOR s IN SELECT nspname FROM pg_namespace
           WHERE nspname NOT IN ('pg_catalog','information_schema') AND nspname NOT LIKE 'pg_%'
             AND pg_get_userbyid(nspowner) = current_user
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO acolira_backup', s);
    EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA %I TO acolira_backup', s);
    EXECUTE format('GRANT SELECT ON ALL SEQUENCES IN SCHEMA %I TO acolira_backup', s);
  END LOOP;
END $$;
