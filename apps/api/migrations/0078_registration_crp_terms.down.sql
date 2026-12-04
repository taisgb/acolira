-- Reversao da 0078: remove a funcao de cadastro com perfil, o aceite e as colunas de CRP/UF.
DROP FUNCTION IF EXISTS auth_api.register_user_with_profile(uuid,text,text,text,text,text,text,text,text,text,text,text);
DROP TABLE IF EXISTS auth_private.registration_consents;
ALTER TABLE auth_private.professional_personal_details
 DROP CONSTRAINT IF EXISTS professional_crp_pair,
 DROP CONSTRAINT IF EXISTS professional_crp_uf_valid,
 DROP CONSTRAINT IF EXISTS professional_crp_number_valid,
 DROP COLUMN IF EXISTS crp_uf,
 DROP COLUMN IF EXISTS crp_number;
