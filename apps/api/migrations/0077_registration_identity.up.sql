-- Identidade informada no cadastro: nome, sobrenome e pronomes, para paciente e profissional.
-- app.users.display_name continua sendo o nome exibido e e derivado pela API (nome + sobrenome).
-- Pronomes ficam em tabelas privadas, sem leitura por outro perfil: pacientes reaproveitam
-- care_private.patient_personal_details (0050); profissionais ganham a tabela abaixo.
CREATE TABLE auth_private.professional_personal_details (
 user_id uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE RESTRICT,
 first_name text NOT NULL,
 last_name text NOT NULL,
 pronouns text NOT NULL,
 pronouns_custom text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT professional_first_name_valid CHECK(length(first_name) BETWEEN 1 AND 100 AND first_name=btrim(first_name)),
 CONSTRAINT professional_last_name_valid CHECK(length(last_name) BETWEEN 1 AND 100 AND last_name=btrim(last_name)),
 CONSTRAINT professional_pronouns_valid CHECK(pronouns IN ('SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY')),
 CONSTRAINT professional_pronouns_custom_valid CHECK(pronouns_custom IS NULL OR (length(pronouns_custom) BETWEEN 1 AND 60 AND pronouns_custom=btrim(pronouns_custom))),
 CONSTRAINT professional_pronouns_consistency CHECK(
   (pronouns='OTHER' AND pronouns_custom IS NOT NULL) OR
   (pronouns<>'OTHER' AND pronouns_custom IS NULL)
 )
);
ALTER TABLE auth_private.professional_personal_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.professional_personal_details FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.professional_personal_details TO acolira_migrator USING(true) WITH CHECK(true);

-- Cadastro com identidade. Reaproveita register_user (e-mail repetido continua em silencio)
-- e so grava a identidade quando o usuario foi criado agora.
CREATE FUNCTION auth_api.register_user_with_identity(
 p_id uuid,p_email text,p_role text,p_name text,p_hash text,
 p_first_name text,p_last_name text,p_pronouns text,p_pronouns_custom text
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_first_name IS NULL OR length(p_first_name) NOT BETWEEN 1 AND 100 OR p_first_name<>btrim(p_first_name)
    OR p_last_name IS NULL OR length(p_last_name) NOT BETWEEN 1 AND 100 OR p_last_name<>btrim(p_last_name)
    OR p_pronouns IS NULL OR p_pronouns NOT IN ('SHE_HER','HE_HIM','THEY_THEM','OTHER','PREFER_NOT_TO_SAY')
    OR (p_pronouns_custom IS NOT NULL AND (length(p_pronouns_custom) NOT BETWEEN 1 AND 60 OR p_pronouns_custom<>btrim(p_pronouns_custom)))
    OR ((p_pronouns='OTHER') <> (p_pronouns_custom IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid registration identity' USING ERRCODE='22023'; END IF;
 PERFORM auth_api.register_user(p_id,p_email,p_role,p_name,p_hash);
 IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=p_id) THEN RETURN; END IF;
 IF p_role='PATIENT' THEN
  INSERT INTO care_private.patient_personal_details(user_id,first_name,last_name,pronouns,pronouns_custom)
  VALUES(p_id,p_first_name,p_last_name,p_pronouns,p_pronouns_custom);
 ELSE
  INSERT INTO auth_private.professional_personal_details(user_id,first_name,last_name,pronouns,pronouns_custom)
  VALUES(p_id,p_first_name,p_last_name,p_pronouns,p_pronouns_custom);
 END IF;
END $$;
REVOKE ALL ON FUNCTION auth_api.register_user_with_identity(uuid,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.register_user_with_identity(uuid,text,text,text,text,text,text,text,text) TO acolira_app;
