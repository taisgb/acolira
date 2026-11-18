// Memory only: preserves pending tool edits across SPA back/forward navigation.
// Cleared on sign-out and account switch so drafts never outlive the account
// that typed them (PR-01).
const pendingSessionDrafts = new Map<string, Record<string, unknown>>();
let generation = 0;

// Capture once when mounting a tool. A late save from a previous account must
// not repopulate the map after sign-out or a new login cleared it.
export function createPendingDraftScope() {
  const captured = generation;
  return {
    get: (id: string) => captured === generation ? pendingSessionDrafts.get(id) : undefined,
    set: (id: string, draft: Record<string, unknown>) => {
      if (captured === generation) pendingSessionDrafts.set(id, draft);
    },
    delete: (id: string) => {
      if (captured === generation) pendingSessionDrafts.delete(id);
    },
  };
}

export function clearPendingSessionDrafts() {
  generation++;
  pendingSessionDrafts.clear();
}
