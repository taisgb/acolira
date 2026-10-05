-- Incremental: preserve existing identities, encrypted content and historical timestamps.
ALTER TABLE app.emotional_records ADD COLUMN client_generated_id uuid,
 ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0),
 ADD CONSTRAINT emotional_client_v7 CHECK(client_generated_id IS NULL OR substring(client_generated_id::text,15,1)='7'),
 ADD CONSTRAINT emotional_client_unique UNIQUE(patient_id,client_generated_id);
ALTER TABLE app.session_items ADD COLUMN client_generated_id uuid,
 ADD COLUMN authored_at timestamptz,
 ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK(version>0),
 ADD CONSTRAINT session_client_v7 CHECK(client_generated_id IS NULL OR substring(client_generated_id::text,15,1)='7'),
 ADD CONSTRAINT session_client_unique UNIQUE(patient_id,client_generated_id);
UPDATE app.session_items SET authored_at=created_at;
ALTER TABLE app.session_items ALTER COLUMN authored_at SET NOT NULL,ALTER COLUMN authored_at SET DEFAULT now();
GRANT INSERT(client_generated_id) ON app.emotional_records TO acolira_app;
GRANT INSERT(client_generated_id,authored_at) ON app.session_items TO acolira_app;
-- Server persistence time is an additional mandatory access boundary. Client time can
-- only restrict historical visibility; it can never grant an otherwise denied access.
ALTER POLICY record_read ON app.emotional_records USING(app.can_read_record(patient_id,created_at) AND app.can_read_record(patient_id,occurred_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
ALTER POLICY session_items_read ON app.session_items USING(app.can_read_record(patient_id,created_at) AND app.can_read_record(patient_id,authored_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
CREATE FUNCTION care_private.bump_content_version() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN NEW.version=OLD.version+1; NEW.updated_at=clock_timestamp(); RETURN NEW; END $$;
REVOKE ALL ON FUNCTION care_private.bump_content_version() FROM PUBLIC;
CREATE TRIGGER emotional_version BEFORE UPDATE ON app.emotional_records FOR EACH ROW EXECUTE FUNCTION care_private.bump_content_version();
CREATE TRIGGER session_version BEFORE UPDATE ON app.session_items FOR EACH ROW EXECUTE FUNCTION care_private.bump_content_version();
CREATE TABLE app.sync_operations (
 patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),dedupe_key text NOT NULL,
 operation_id uuid CHECK(operation_id IS NULL OR substring(operation_id::text,15,1)='7'),
 resource_type text NOT NULL CHECK(resource_type IN ('EMOTIONAL_RECORD','SESSION_ITEM')),
 action text NOT NULL CHECK(action IN ('CREATE','UPDATE','DELETE')),
 client_generated_id uuid,resource_id uuid NOT NULL,request_encrypted jsonb NOT NULL CHECK(jsonb_typeof(request_encrypted)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(patient_id,dedupe_key),UNIQUE(patient_id,operation_id)
);
CREATE INDEX sync_create_lookup ON app.sync_operations(patient_id,resource_type,client_generated_id) WHERE action='CREATE';
ALTER TABLE app.sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.sync_operations FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.sync_operations TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY sync_owner_read ON app.sync_operations FOR SELECT TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY sync_owner_insert ON app.sync_operations FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
GRANT SELECT ON app.sync_operations TO acolira_app;
GRANT INSERT(patient_id,dedupe_key,operation_id,resource_type,action,client_generated_id,resource_id,request_encrypted) ON app.sync_operations TO acolira_app;
