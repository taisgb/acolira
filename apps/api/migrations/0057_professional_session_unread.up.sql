-- Private in-app read receipts for new shared notes and audio. Existing records are not reclassified as unread.
-- No backfill, no clinical text, no push notifications, no read access for acolira_app.
CREATE TABLE auth_private.professional_session_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  psychologist_id uuid NOT NULL REFERENCES app.users(id),
  relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),
  item_id uuid NOT NULL REFERENCES app.session_items(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (psychologist_id, relationship_id, item_id)
);
CREATE INDEX professional_session_notifications_feed
  ON auth_private.professional_session_notifications(psychologist_id, created_at DESC, id DESC);
CREATE INDEX professional_session_notifications_unread
  ON auth_private.professional_session_notifications(psychologist_id)
  WHERE read_at IS NULL;
ALTER TABLE auth_private.professional_session_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.professional_session_notifications FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON auth_private.professional_session_notifications
  TO acolira_migrator USING (true) WITH CHECK (true);
REVOKE ALL ON auth_private.professional_session_notifications FROM PUBLIC, acolira_app;

-- Capture *new* events at insertion time. Existing records do not become unread
-- when this migration is deployed; a later consent/link does not create a false alert.
CREATE FUNCTION auth_private.capture_professional_session_notification() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN RETURN NEW; END IF;
  INSERT INTO auth_private.professional_session_notifications
    (psychologist_id, relationship_id, item_id, created_at)
  SELECT r.psychologist_id, r.id, NEW.id, NEW.created_at
  FROM app.psychologist_patient_relationships r
  JOIN app.users professional ON professional.id=r.psychologist_id
  JOIN app.users patient ON patient.id=r.patient_id
  WHERE r.patient_id=NEW.patient_id
    AND r.status='ACTIVE'
    AND NEW.authored_at>=r.history_access_from
    AND NEW.created_at>=r.started_at
    AND professional.status='ACTIVE' AND professional.role='PSYCHOLOGIST'
    AND patient.status='ACTIVE' AND patient.role='PATIENT'
  ON CONFLICT(psychologist_id,relationship_id,item_id) DO NOTHING;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION auth_private.capture_professional_session_notification() FROM PUBLIC, acolira_app;
CREATE TRIGGER capture_professional_session_notification
  AFTER INSERT ON app.session_items
  FOR EACH ROW EXECUTE FUNCTION auth_private.capture_professional_session_notification();

-- Recheck relationship, patient status, consent history and entitlement *at read time*.
-- A revoked or ended relationship must immediately lose list/count/read access.
CREATE FUNCTION auth_private.professional_session_notification_visible(p_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT app.is_active_actor('PSYCHOLOGIST') AND EXISTS (
    SELECT 1
    FROM auth_private.professional_session_notifications n
    JOIN app.psychologist_patient_relationships r ON r.id=n.relationship_id
    JOIN app.session_items e ON e.id=n.item_id AND e.patient_id=r.patient_id
    JOIN app.users patient ON patient.id=r.patient_id
    WHERE n.id=p_id AND n.psychologist_id=app.current_user_id()
      AND r.psychologist_id=n.psychologist_id AND r.status='ACTIVE'
      AND patient.status='ACTIVE' AND patient.role='PATIENT'
      AND e.deleted_at IS NULL AND e.authored_at>=r.history_access_from
      AND e.created_at>=r.started_at
      AND app.can_read_record(e.patient_id, e.created_at)
      AND app.can_read_record(e.patient_id, e.authored_at)
  )
$$;
REVOKE ALL ON FUNCTION auth_private.professional_session_notification_visible(uuid) FROM PUBLIC, acolira_app;

CREATE OR REPLACE FUNCTION auth_api.professional_unread_updates_count() RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT CASE WHEN app.is_active_actor('PSYCHOLOGIST') THEN
    (SELECT count(*) FROM auth_private.professional_emotion_notifications n
      WHERE n.psychologist_id=app.current_user_id() AND n.read_at IS NULL
        AND auth_private.professional_emotion_notification_visible(n.id))
    +
    (SELECT count(*) FROM auth_private.professional_session_notifications n WHERE n.psychologist_id=app.current_user_id() AND n.read_at IS NULL AND auth_private.professional_session_notification_visible(n.id))
    +
    (SELECT count(*) FROM auth_private.professional_notifications n
      WHERE n.user_id=app.current_user_id() AND n.read_at IS NULL
        AND n.created_at>=now()-interval '30 days'
        AND auth_private.professional_notice_visible(n.id))
  ELSE 0::bigint END
$$;

CREATE FUNCTION auth_api.list_professional_session_updates(p_before timestamptz,p_before_id uuid)
RETURNS TABLE(id uuid,item_id uuid,patient_id uuid,patient_name text,
  item_type text,created_at timestamptz,authored_at timestamptz,read_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT n.id, e.id, e.patient_id, p.display_name, e.type,
         n.created_at, e.authored_at, n.read_at
  FROM auth_private.professional_session_notifications n
  JOIN app.session_items e ON e.id=n.item_id
  CROSS JOIN LATERAL care_api.patient_summary(e.patient_id) p
  WHERE n.psychologist_id=app.current_user_id()
    AND app.is_active_actor('PSYCHOLOGIST')
    AND (p_before IS NULL OR (n.created_at,n.id)<(p_before,p_before_id))
    AND auth_private.professional_session_notification_visible(n.id)
  ORDER BY n.created_at DESC,n.id DESC LIMIT 20
$$;

CREATE FUNCTION auth_api.read_professional_session_update(p_id uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE updated integer;
BEGIN
  IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_id IS NULL THEN RETURN false; END IF;
  UPDATE auth_private.professional_session_notifications n
    SET read_at=coalesce(n.read_at,now())
    WHERE n.id=p_id AND n.psychologist_id=app.current_user_id()
      AND auth_private.professional_session_notification_visible(n.id);
  GET DIAGNOSTICS updated = ROW_COUNT;
  RETURN updated > 0;
END $$;

REVOKE ALL ON FUNCTION auth_api.professional_unread_updates_count(),
  auth_api.list_professional_session_updates(timestamptz,uuid),
  auth_api.read_professional_session_update(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.professional_unread_updates_count(),
  auth_api.list_professional_session_updates(timestamptz,uuid),
  auth_api.read_professional_session_update(uuid) TO acolira_app;

