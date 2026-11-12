-- Controlled rollback: restaura as FKs sem cascade.
ALTER TABLE auth_private.professional_session_notifications
  DROP CONSTRAINT professional_session_notifications_item_id_fkey,
  ADD CONSTRAINT professional_session_notifications_item_id_fkey
    FOREIGN KEY (item_id) REFERENCES app.session_items(id);
ALTER TABLE auth_private.professional_emotion_notifications
  DROP CONSTRAINT professional_emotion_notifications_record_id_fkey,
  ADD CONSTRAINT professional_emotion_notifications_record_id_fkey
    FOREIGN KEY (record_id) REFERENCES app.emotional_records(id);
