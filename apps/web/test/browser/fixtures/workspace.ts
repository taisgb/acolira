import type { Page } from "@playwright/test";
import type { ProfessionalOverview } from "../../../src/lib/types";

const id = "0199ac11-1000-7000-8000-000000000001";
const tool = {
  id, toolVersionId: id,
  definition: {
    code: "TEST_ACTIVITY", name: "Atividade de teste", slug: "atividade", version: "1",
    category: "THERAPEUTIC", usageLevel: "CLINICIAN_ASSIGNED", estimatedDuration: "5 minutos",
    description: "Uma atividade para organizar reflexões.", approaches: [], goals: [], topics: [],
    rules: { firstAssignmentInstruction: false, requiresGuidance: false, phases: ["MAIN"], artifact: false },
    assignmentFields: [{ key: "rounds", required: false, field: { kind: "list", min: 0, max: 3, unique: false, item: { kind: "number", min: 1, max: 10, integer: true } } }],
    defaults: {}, steps: [],
  },
};
export async function fixture(page: Page, role: string, failing = false) {
  let invitations: unknown[] = [];
  await page.route("**/api/backend/**", async route => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (path === "/me") return route.fulfill({ json: { id, role, displayName: "Pessoa de teste", email: "test@example.test", emailVerified: true } });
    if (failing) return route.fulfill({ status: 503, json: { code: "API_UNAVAILABLE" } });
    let json: unknown = [];
    if (path === "/subscriptions/me") json = { id, plan_code: "BETA", plan_name: "Beta", status: "BETA", current_checkout_id: null, current_period_end: null };
    else if (path === "/patient/professional-space") json = null;
    else if (path === "/me/professional-space") json = { spaceName: null, welcomeMessage: null, accentTheme: "SAGE", logoAvailable: false, slug: null, hostname: null, enabled: true, active: false, publicBio: null, guidance: null, registration: null, showCrp: false, showBio: false, siteUrl: null, schedulingUrl: null, whatsappUrl: null, instagramUrl: null };
    else if (path === "/me/entitlements") json = { ADVANCED_ANALYTICS: false, PDF_REPORTS: false, AUDIO_SESSION_ITEMS: false, PATIENT_LIMIT: 4 };
    else if (path === "/admin/overview") json = { patients: 0, psychologists: 0, activeRelationships: 0, currentTrials: 0, betaSubscriptions: 0, activePaidSubscriptions: 0, contractedMrrCents: 0 };
    else if (path === "/admin/background-jobs/workers") json = { total: 0, needsAttention: 0, sampledAt: new Date().toISOString(), items: [] };
    else if (path === "/admin/background-jobs/overview") json = { sampledAt: new Date().toISOString(), queues: [] };
    else if (path === "/therapeutic-tools") json = [tool];
    else if (path === "/psychologist/dashboard") json = { patientCount: 1, pendingInvitationCount: 0, recordCount24Hours: 0, assignedToolCount: 0, recordCount30Days: 0, patients: [], daily: [], recent: [] } satisfies ProfessionalOverview;
    else if (path === "/psychologist/patients/overview") {
      const search = new URL(route.request().url()).searchParams.get("search") ?? "";
      const patients = "Pessoa de teste".toLocaleLowerCase("pt-BR").includes(search.toLocaleLowerCase("pt-BR")) ? [{ id, displayName: "Pessoa de teste", relationshipId: id, lastRecordedAt: null, recordsThisWeek: 0, records30Days: 0, dailyCounts: [0, 0, 0, 0, 0, 0, 0], topEmotions: [] }] : [];
      json = { total: patients.length, counts: { all: 1, withRecords: 0, withoutRecords: 1 }, patients };
    }
    else if (path === "/psychologist/patients") json = [{ id, displayName: "Pessoa de teste", relationshipId: id }];
    else if (path === "/admin/beta/invitations") { invitations = [{ id, psychologist_id: null, status: "PENDING", expires_at: "2026-10-05T12:00:00Z" }]; json = { id }; }
    else if (path === "/admin/invitations") json = invitations;
    else if (path === `/tool-sessions/${id}`) json = { id, patientId: id, assignmentId: id, toolVersionId: id, status: "IN_PROGRESS", phase: "MAIN", revision: 1, startedAt: "2026-10-03T12:00:00Z", lastSavedAt: "2026-10-03T12:00:00Z", configuration: {}, definition: tool.definition, answers: [], applicableStepKeys: [], artifactContent: null, sourceContext: null };
    await route.fulfill({ json });
  });
}
