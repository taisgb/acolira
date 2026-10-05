-- The identity context alone is not enough after account blocking or role changes.
-- Keep session metadata subject to the same live actor check as clinical resources.
ALTER POLICY sessions_read_self ON app.sessions
  USING (user_id = app.current_user_id()
    AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')));
