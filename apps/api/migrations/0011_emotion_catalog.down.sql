DROP TRIGGER record_emotion_guard ON app.emotional_records;
ALTER TABLE app.emotional_records DROP COLUMN emotion_variant_id;
CREATE OR REPLACE FUNCTION care_private.guard_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM app.emotions WHERE id=NEW.emotion_id AND is_active) THEN RAISE EXCEPTION 'invalid emotion' USING ERRCODE='23514'; END IF;
 RETURN NEW; END $$;
CREATE TRIGGER record_emotion_guard BEFORE INSERT OR UPDATE OF emotion_id ON app.emotional_records FOR EACH ROW EXECUTE FUNCTION care_private.guard_record();
DROP FUNCTION care_private.seed_emotions();
DROP TABLE app.emotion_variants;
ALTER POLICY catalog_read ON app.emotions USING(is_active AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')));
ALTER TABLE app.emotions ADD COLUMN category text NOT NULL DEFAULT 'EMOTION';
ALTER TABLE app.emotions DROP COLUMN valence,DROP COLUMN created_at,DROP COLUMN updated_at;
DROP TYPE app.emotion_valence;
-- Deliberately retain catalog IDs, labels and activation states; never delete referenced history on rollback.
