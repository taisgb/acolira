-- Reversao da 0076: remove somente a funcao de busca por identificador. Nenhum dado e alterado.
DROP FUNCTION IF EXISTS care_api.get_care_goal(uuid,uuid);
