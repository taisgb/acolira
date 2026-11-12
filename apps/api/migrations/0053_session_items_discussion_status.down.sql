-- ATENÇÃO: rollback destrutivo: descarta as marcações de assuntos já conversados.
REVOKE UPDATE (discussed_at) ON app.session_items FROM acolira_app;
ALTER TABLE app.session_items DROP COLUMN discussed_at;
