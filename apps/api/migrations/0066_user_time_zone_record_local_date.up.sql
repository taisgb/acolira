-- 0066: fuso IANA por usuário e data local nos registros emocionais NOVOS.
-- Sem backfill: nenhuma linha existente é reescrita (as colunas novas nascem NULL).
-- Registros antigos mantêm time_zone/local_date NULOS e, na leitura, usam o fallback da aplicação.

-- Nome IANA do tipo Area/Local (ou 'UTC') presente em pg_timezone_names. Rejeita abreviações e
-- offsets ('BRT', '-03', 'UTC-3', 'Etc/GMT+3'). Comparação exata (diferencia maiúsculas).
CREATE FUNCTION app.is_valid_time_zone(p_name text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT p_name IS NOT NULL AND length(p_name)<=64 AND (
   p_name='UTC' OR (
     p_name ~ '^[A-Z][A-Za-z]+(/[A-Za-z0-9_+-]+){1,2}$'
     AND p_name !~ '^(Etc|SystemV|posix|right)/'
     AND EXISTS(SELECT 1 FROM pg_timezone_names z WHERE z.name=p_name)
   ))
$$;
REVOKE ALL ON FUNCTION app.is_valid_time_zone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.is_valid_time_zone(text) TO acolira_app;

-- Fuso do usuário (PACIENTE e PSICÓLOGA). Gravação somente via care_api.set_own_time_zone.
ALTER TABLE app.users ADD COLUMN time_zone text, ADD COLUMN time_zone_source text,
 ADD CONSTRAINT users_time_zone_pair CHECK(
   (time_zone IS NULL AND time_zone_source IS NULL)
   OR (time_zone IS NOT NULL AND time_zone_source IS NOT NULL AND time_zone_source IN ('DEVICE','MANUAL')));

CREATE FUNCTION care_private.guard_user_time_zone() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.time_zone IS NOT NULL AND NOT app.is_valid_time_zone(NEW.time_zone) THEN
  RAISE EXCEPTION 'Invalid time zone' USING ERRCODE='22023';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_user_time_zone BEFORE INSERT OR UPDATE OF time_zone ON app.users
 FOR EACH ROW EXECUTE FUNCTION care_private.guard_user_time_zone();

-- Altera somente a linha do próprio usuário ativo. MANUAL sempre grava; DEVICE só grava se o valor
-- atual for nulo ou de origem DEVICE (o ajuste manual prevalece). Devolve o estado resultante.
CREATE FUNCTION care_api.set_own_time_zone(p_time_zone text,p_source text)
RETURNS TABLE(time_zone text,time_zone_source text)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); cur_tz text; cur_src text;
BEGIN
 IF uid IS NULL OR NOT (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')) THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF p_source IS NULL OR p_source NOT IN ('DEVICE','MANUAL') OR NOT app.is_valid_time_zone(p_time_zone) THEN
  RAISE EXCEPTION 'Invalid time zone' USING ERRCODE='22023';
 END IF;
 SELECT u.time_zone,u.time_zone_source INTO cur_tz,cur_src FROM app.users u WHERE u.id=uid FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Access denied' USING ERRCODE='42501'; END IF;
 IF (p_source='MANUAL' OR cur_src IS NULL OR cur_src='DEVICE')
    AND (cur_tz IS DISTINCT FROM p_time_zone OR cur_src IS DISTINCT FROM p_source) THEN
  UPDATE app.users u SET time_zone=p_time_zone,time_zone_source=p_source,updated_at=now() WHERE u.id=uid;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'TIME_ZONE_CHANGED','user',uid);
 END IF;
 RETURN QUERY SELECT u.time_zone,u.time_zone_source FROM app.users u WHERE u.id=uid;
END $$;

-- Volta ao automático: limpa o fuso; o aparelho volta a informá-lo com origem DEVICE.
CREATE FUNCTION care_api.clear_own_time_zone() RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();
BEGIN
 IF uid IS NULL OR NOT (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')) THEN
  RAISE EXCEPTION 'Access denied' USING ERRCODE='42501';
 END IF;
 IF EXISTS(SELECT 1 FROM app.users u WHERE u.id=uid AND u.time_zone IS NOT NULL) THEN
  UPDATE app.users u SET time_zone=NULL,time_zone_source=NULL,updated_at=now() WHERE u.id=uid;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'TIME_ZONE_CLEARED','user',uid);
 END IF;
END $$;

-- Uso interno do cálculo de indicadores: fuso armazenado de um paciente com acesso ativo da psicóloga.
-- Nunca é devolvido em respostas da API.
CREATE FUNCTION care_api.patient_time_zone(p_id uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.time_zone FROM app.users u WHERE u.id=p_id AND app.can_access_patient(p_id)
$$;

REVOKE ALL ON FUNCTION care_api.set_own_time_zone(text,text),care_api.clear_own_time_zone(),care_api.patient_time_zone(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.set_own_time_zone(text,text),care_api.clear_own_time_zone(),care_api.patient_time_zone(uuid) TO acolira_app;

-- Registros: fuso em vigor na autoria e data local derivada. Linhas existentes permanecem NULAS.
ALTER TABLE app.emotional_records ADD COLUMN time_zone text, ADD COLUMN local_date date,
 ADD CONSTRAINT emotional_records_time_zone_pair CHECK((time_zone IS NULL)=(local_date IS NULL));

-- A aplicação fornece apenas time_zone; local_date é sempre calculada aqui, com o fuso JÁ gravado no registro.
CREATE FUNCTION care_private.set_record_local_date() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.time_zone IS NULL THEN
  NEW.local_date:=NULL;
 ELSE
  IF NOT app.is_valid_time_zone(NEW.time_zone) THEN RAISE EXCEPTION 'Invalid time zone' USING ERRCODE='22023'; END IF;
  NEW.local_date:=(NEW.occurred_at AT TIME ZONE NEW.time_zone)::date;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER set_record_local_date BEFORE INSERT OR UPDATE OF occurred_at,time_zone ON app.emotional_records
 FOR EACH ROW EXECUTE FUNCTION care_private.set_record_local_date();

GRANT INSERT (time_zone) ON app.emotional_records TO acolira_app;
REVOKE ALL ON FUNCTION care_private.guard_user_time_zone(),care_private.set_record_local_date() FROM PUBLIC;
