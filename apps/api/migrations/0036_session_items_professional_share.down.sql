-- Rollback access rule only; do not remove or decrypt patient content.
ALTER POLICY session_items_read ON app.session_items
  USING (patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
