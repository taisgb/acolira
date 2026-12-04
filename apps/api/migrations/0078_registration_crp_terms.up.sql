-- Cadastro: CRP e UF do profissional e aceite de Termos de Uso e Politica de Privacidade.
-- CRP e UF ficam em tabela privada ja existente (0077), sem leitura por outro perfil.
-- Nao ha consulta ao conselho: so formato (numero 3 a 8 digitos, UF valida).
ALTER TABLE auth_private.professional_personal_details
 ADD COLUMN crp_number text,
 ADD COLUMN crp_uf text,
 ADD CONSTRAINT professional_crp_number_valid CHECK(crp_number IS NULL OR crp_number ~ '^[0-9]{3,8}$'),
 ADD CONSTRAINT professional_crp_uf_valid CHECK(crp_uf IS NULL OR crp_uf IN ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
 ADD CONSTRAINT professional_crp_pair CHECK((crp_number IS NULL) = (crp_uf IS NULL));

CREATE TABLE auth_private.registration_consents (
 user_id uuid PRIMARY KEY REFERENCES app.users(id) ON DELETE RESTRICT,
 terms_version text NOT NULL,
 accepted_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT registration_consent_version_valid CHECK(terms_version ~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$')
);
ALTER TABLE auth_private.registration_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.registration_consents FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.registration_consents TO acolira_migrator USING(true) WITH CHECK(true);

CREATE FUNCTION auth_api.register_user_with_profile(
 p_id uuid,p_email text,p_role text,p_name text,p_hash text,
 p_first_name text,p_last_name text,p_pronouns text,p_pronouns_custom text,
 p_crp_number text,p_crp_uf text,p_terms_version text
) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_terms_version IS NULL OR p_terms_version !~ '^[0-9]{4}-[0-9]{2}(-[0-9]{2})?$'
    OR (p_role='PSYCHOLOGIST' AND (p_crp_number IS NULL OR p_crp_uf IS NULL))
    OR (p_role<>'PSYCHOLOGIST' AND (p_crp_number IS NOT NULL OR p_crp_uf IS NOT NULL))
 THEN RAISE EXCEPTION 'Invalid registration profile' USING ERRCODE='22023'; END IF;
 PERFORM auth_api.register_user_with_identity(p_id,p_email,p_role,p_name,p_hash,p_first_name,p_last_name,p_pronouns,p_pronouns_custom);
 IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=p_id) THEN RETURN; END IF;
 INSERT INTO auth_private.registration_consents(user_id,terms_version) VALUES(p_id,p_terms_version);
 IF p_role='PSYCHOLOGIST' THEN
  UPDATE auth_private.professional_personal_details SET crp_number=p_crp_number,crp_uf=p_crp_uf WHERE user_id=p_id;
 END IF;
END $$;
REVOKE ALL ON FUNCTION auth_api.register_user_with_profile(uuid,text,text,text,text,text,text,text,text,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.register_user_with_profile(uuid,text,text,text,text,text,text,text,text,text,text,text) TO acolira_app;
