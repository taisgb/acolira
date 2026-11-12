-- Rollback de 0066: remove trigger, funções e colunas.
-- ATENÇÃO: descarta os fusos gravados (users.time_zone/time_zone_source e
-- emotional_records.time_zone/local_date); depois do rollback os dias dos registros voltam ao
-- fallback único de ACTIVITY_TIME_ZONE. Nenhuma outra coluna é alterada.
DROP TRIGGER set_record_local_date ON app.emotional_records;
DROP FUNCTION care_private.set_record_local_date();
ALTER TABLE app.emotional_records DROP CONSTRAINT emotional_records_time_zone_pair,
 DROP COLUMN local_date, DROP COLUMN time_zone;
DROP FUNCTION care_api.patient_time_zone(uuid);
DROP FUNCTION care_api.clear_own_time_zone();
DROP FUNCTION care_api.set_own_time_zone(text,text);
DROP TRIGGER guard_user_time_zone ON app.users;
DROP FUNCTION care_private.guard_user_time_zone();
ALTER TABLE app.users DROP CONSTRAINT users_time_zone_pair,
 DROP COLUMN time_zone_source, DROP COLUMN time_zone;
DROP FUNCTION app.is_valid_time_zone(text);
