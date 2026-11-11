DROP FUNCTION IF EXISTS auth_api.read_professional_emotional_record(uuid);
-- Controlled rollback. Remove only objects introduced by this migration.
DROP FUNCTION IF EXISTS auth_api.read_professional_emotion_update(uuid);
DROP FUNCTION IF EXISTS auth_api.list_professional_emotion_updates(timestamptz,uuid);
DROP FUNCTION IF EXISTS auth_api.professional_unread_updates_count();
DROP FUNCTION IF EXISTS auth_private.professional_emotion_notification_visible(uuid);
DROP TRIGGER IF EXISTS capture_professional_emotion_notification ON app.emotional_records;
DROP FUNCTION IF EXISTS auth_private.capture_professional_emotion_notification();
DROP TABLE IF EXISTS auth_private.professional_emotion_notifications;
