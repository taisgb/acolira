// Memory only: preserves pending tool edits across SPA back/forward navigation.
// Cleared on sign-out and account switch so drafts never outlive the account
// that typed them (PR-01).
export const pendingSessionDrafts = new Map<string, Record<string, unknown>>();

export function clearPendingSessionDrafts() {
  pendingSessionDrafts.clear();
}
