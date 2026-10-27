-- New emotional records require 1–4 structured categories and are shared with the
-- linked psychologist. Existing records are NOT backfilled: earlier refusals are
-- preserved until the patient explicitly edits that record with categories.
CREATE FUNCTION app.check_emotional_record_context()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER
SET search_path = pg_catalog
AS $fn$
BEGIN
  -- Preserve historical rows when their sharing fields are not being modified.
  IF TG_OP = 'UPDATE' THEN
    IF NEW.context_tags IS NOT DISTINCT FROM OLD.context_tags
       AND NEW.context_analysis_allowed IS NOT DISTINCT FROM OLD.context_analysis_allowed THEN
      RETURN NEW;
    END IF;
  END IF;

  IF cardinality(NEW.context_tags) < 1 OR cardinality(NEW.context_tags) > 4
     OR NEW.context_analysis_allowed IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'At least one context category and sharing are required'
      USING ERRCODE = '23514', CONSTRAINT = 'record_context_required';
  END IF;
  RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION app.check_emotional_record_context() FROM PUBLIC;

CREATE TRIGGER required_emotional_record_context
BEFORE INSERT OR UPDATE OF context_tags, context_analysis_allowed
ON app.emotional_records FOR EACH ROW
EXECUTE FUNCTION app.check_emotional_record_context();
