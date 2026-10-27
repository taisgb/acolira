-- Session preparation is shared with the linked professional. Patient controls history window.
-- Reuse the same RLS predicate as emotional records: actor, verified active relationship,
-- professional account access, and both the original device and server timestamps.
-- Never loosen UPDATE/INSERT: the patient retains sole write/delete authority.
ALTER POLICY session_items_read ON app.session_items
  USING (
    app.can_read_record(patient_id, created_at)
    AND app.can_read_record(patient_id, authored_at)
    AND (deleted_at IS NULL OR patient_id=app.current_user_id())
  );
