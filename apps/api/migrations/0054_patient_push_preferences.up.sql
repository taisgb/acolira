-- Patient push preferences: use the existing private preferences table created by 0045.
-- All categories remain opt-in. No patient clinical content is stored here.
ALTER TABLE auth_private.notification_preferences
  DROP CONSTRAINT notification_preferences_kind_check;
ALTER TABLE auth_private.notification_preferences
  ADD CONSTRAINT notification_preferences_kind_check
  CHECK (kind IN ('LINK_ACCEPTED','ACTIVITY_COMPLETED','GOAL_CHECKIN',
                  'GOAL','ACTIVITY','INVITATION'));

CREATE FUNCTION auth_api.patient_push_preferences()
RETURNS TABLE(kind text, enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT kinds.kind, coalesce(p.enabled,false)
 FROM unnest(ARRAY['GOAL','ACTIVITY','INVITATION']::text[]) AS kinds(kind)
 LEFT JOIN auth_private.notification_preferences p
   ON p.user_id=app.current_user_id() AND p.kind=kinds.kind
 WHERE app.is_active_actor('PATIENT')
$$;

CREATE FUNCTION auth_api.set_patient_push_preference(p_kind text, p_enabled boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT app.is_active_actor('PATIENT') OR p_enabled IS NULL OR p_kind IS NULL
   OR p_kind NOT IN ('GOAL','ACTIVITY','INVITATION') THEN RETURN false; END IF;
 INSERT INTO auth_private.notification_preferences(user_id,kind,enabled)
 VALUES(app.current_user_id(),p_kind,p_enabled)
 ON CONFLICT(user_id,kind) DO UPDATE SET enabled=EXCLUDED.enabled;
 IF NOT p_enabled THEN
   UPDATE auth_private.push_outbox q SET finished_at=now()
   WHERE q.user_id=app.current_user_id() AND q.kind=p_kind AND q.finished_at IS NULL;
 END IF;
 RETURN true;
END $$;

-- Server-side enforcement, not merely a switch stored on the phone.
-- Applies to every new job, including jobs created by existing 0044 triggers.
CREATE FUNCTION auth_private.require_patient_push_opt_in()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM auth_private.notification_preferences p
   JOIN app.users u ON u.id=p.user_id
   WHERE p.user_id=NEW.user_id AND p.kind=NEW.kind AND p.enabled
     AND u.role='PATIENT' AND u.status='ACTIVE'
 ) THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER patient_push_opt_in
 BEFORE INSERT ON auth_private.push_outbox
 FOR EACH ROW EXECUTE FUNCTION auth_private.require_patient_push_opt_in();

-- Prevent previously queued, non-opted-in notifications from being delivered.
UPDATE auth_private.push_outbox q SET finished_at=now()
WHERE q.finished_at IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM auth_private.notification_preferences p
    WHERE p.user_id=q.user_id AND p.kind=q.kind AND p.enabled
  );

REVOKE ALL ON FUNCTION auth_api.patient_push_preferences(),
  auth_api.set_patient_push_preference(text,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.patient_push_preferences(),
  auth_api.set_patient_push_preference(text,boolean) TO acolira_app;
REVOKE ALL ON FUNCTION auth_private.require_patient_push_opt_in() FROM PUBLIC,acolira_app;
