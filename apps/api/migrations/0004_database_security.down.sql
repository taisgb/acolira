-- Local/disposable rollback only: restore the previous identity-phase policy.
ALTER POLICY sessions_read_self ON app.sessions
  USING (user_id = app.current_user_id());
