-- Estado de conversa é controlado pelo próprio paciente.
-- RLS e autorização de conteúdo continuam sendo as políticas existentes.
ALTER TABLE app.session_items
  ADD COLUMN discussed_at timestamptz NULL;

-- A coluna é mutável exclusivamente por pacientes autorizados pela política UPDATE.
GRANT UPDATE (discussed_at) ON app.session_items TO acolira_app;

COMMENT ON COLUMN app.session_items.discussed_at IS
  'Momento em que o paciente marcou o assunto como conversado; NULL = pendente.';
