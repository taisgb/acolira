import { test, expect, type Page } from "@playwright/test";
import type { ProfessionalOverview } from "../../src/lib/types";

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
async function fixture(page: Page, role: string, failing = false) {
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

const screens: [string, string][] = [
  ...["/app", "/app/historico", "/app/sessao", "/app/vinculos", "/app/ferramentas", "/app/conta", `/app/ferramentas/sessoes/${id}`].map(path => ["PATIENT", path] as [string, string]),
  ...["/app", "/app/pacientes", `/app/pacientes/${id}`, "/app/convites", "/app/biblioteca", "/app/espaco", "/app/assinatura", "/app/conta"].map(path => ["PSYCHOLOGIST", path] as [string, string]),
  ...["/admin", "/admin/users", "/admin/subscriptions", "/admin/plans", "/admin/relationships", "/admin/invitations", "/admin/audit", "/admin/operacao", "/admin/financeiro", "/app/conta"].map(path => ["ADMIN", path] as [string, string]),
];
for (const width of [1440, 375]) for (const [role, path] of screens) {
  test(`${role} ${path} renders at ${width}px`, async ({ page }) => {
    const crashes: string[] = [];
    page.on("pageerror", error => crashes.push(error.message));
    await page.setViewportSize({ width, height: 900 });
    await fixture(page, role);
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("Carregando seu espaço…")).toHaveCount(0);
    await expect(page.getByText("Página indisponível", { exact: true })).toHaveCount(0);
    expect(crashes).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}
test("library cancellation does not claim success and list fields use controls", async ({ page }) => {
  await fixture(page, "PSYCHOLOGIST");
  await page.goto("/app/biblioteca");
  await page.getByRole("button", { name: "Ver e indicar" }).click();
  await page.getByRole("button", { name: "Indicar a paciente" }).click();
  await page.getByRole("button", { name: "Adicionar item" }).click();
  await expect(page.getByRole("button", { name: "3", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "3", exact: true }).click();
  await expect(page.getByRole("button", { name: "3", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByPlaceholder("Use JSON para esta estrutura")).toHaveCount(0);
  await page.getByRole("button", { name: "Cancelar", exact: true }).click();
  await expect(page.getByText("Ferramenta indicada ao paciente.")).toHaveCount(0);
});
test("admin invitation refreshes the list after submission", async ({ page }) => {
  await fixture(page, "ADMIN");
  await page.goto("/admin/invitations");
  await expect(page.getByText("Nenhum convite encontrado")).toBeVisible();
  await page.getByLabel("E-mail", { exact: true }).fill("beta@example.test");
  await page.getByRole("button", { name: "Enviar convite Beta" }).click();
  await expect(page.getByText("Convite preparado para envio por e-mail.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar convite" })).toBeVisible();
});
test("patient search explains no matches and can reset", async ({ page }) => {
  await fixture(page, "PSYCHOLOGIST");
  await page.goto("/app/pacientes");
  await page.getByPlaceholder("Buscar por nome").fill("inexistente");
  await expect(page.getByRole("heading", { name: "Nenhum paciente encontrado", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Limpar busca" }).click();
  await expect(page.getByRole("link", { name: /Pessoa de teste/ })).toBeVisible();
});
test("service failure offers retry instead of an empty screen", async ({ page }) => {
  await fixture(page, "PATIENT", true);
  await page.goto("/app/historico");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("button", { name: "Tentar novamente" })).toBeVisible();
});
