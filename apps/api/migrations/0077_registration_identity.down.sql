-- Reversao da 0077: remove a funcao de cadastro com identidade e a tabela privada dos profissionais.
-- Os dados dos pacientes em care_private.patient_personal_details pertencem a 0050 e nao sao tocados.
DROP FUNCTION IF EXISTS auth_api.register_user_with_identity(uuid,text,text,text,text,text,text,text,text);
DROP TABLE IF EXISTS auth_private.professional_personal_details;
