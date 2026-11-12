-- Recibos de não-lidos não têm valor sem o item de origem; a exclusão/retenção não deve ser bloqueada por eles.
ALTER TABLE auth_private.professional_session_notifications
  DROP CONSTRAINT professional_session_notifications_item_id_fkey,
  ADD CONSTRAINT professional_session_notifications_item_id_fkey
    FOREIGN KEY (item_id) REFERENCES app.session_items(id) ON DELETE CASCADE;
ALTER TABLE auth_private.professional_emotion_notifications
  DROP CONSTRAINT professional_emotion_notifications_record_id_fkey,
  ADD CONSTRAINT professional_emotion_notifications_record_id_fkey
    FOREIGN KEY (record_id) REFERENCES app.emotional_records(id) ON DELETE CASCADE;
