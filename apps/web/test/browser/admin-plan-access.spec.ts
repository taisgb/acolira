import { expect, test, type Page } from "@playwright/test";

const adminId = "0199ac11-1000-7000-8000-000000000001";
const psychId = "0199ac11-1000-7000-8000-0000000000c1";
const planId = "0199ac11-1000-7000-8000-0000000000a1";
const grantId = "0199ac11-1000-7000-8000-0000000000b1";
const iso = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();
const justification = "Cortesia aprovada em reuniao comercial";

function view(overrides: Record<string, unknown> = {}) {
  return {
    psychologist: { id: psychId, displayName: "Marina Prado", status: "ACTIVE", emailVerified: true },
    subscription: { planCode: "TRIAL", planName: "Teste", planKind: "TRIAL", status: "TRIALING", displayStatus: "TRIALING", currentPeriodStart: null, currentPeriodEnd: null, billingCycle: null, amountCents: 0, currency: "BRL", validNow: true },
    payment: { subscriptionStatus: "TRIALING", paidUntil: null, pendingCheckout: false, lastPayment: null },
    program: { kind: "NONE", therapeuticLibraryBetaEnabled: false },
    trial: { startedAt: iso(-5), endsAt: iso(25), active: true },
    currentGrant: null,
    scheduledGrant: null,
    patientLimit: { default: 4, individual: null, effective: 4, activeRelationships: 3 },
    effective: { hasAccess: true, features: ["EMOTIONAL_HISTORY"] },
    history: { grants: [], patientLimits: [] },
    ...overrides,
  };
}
const grant = { id: grantId, planCode: "PROFESSIONAL", planName: "Profissional", startsAt: iso(-1), endsAt: iso(29), createdAt: iso(-1), createdBy: adminId, reasonCode: "COURTESY", justification, status: "ACTIVE", revokedAt: null, revokedBy: null, revokeReasonCode: null, revokeJustification: null };

async function setup(page: Page, opts: { planGrants: boolean; state?: { view: Record<string, unknown> }; onWrite?: (method: string, path: string, body: Record<string, unknown> | null) => { status: number; json: unknown } }) {
  const state = opts.state ?? { view: view() };
  await page.route("**/api/backend/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/backend", "");
    if (path === "/me") return route.fulfill({ json: { id: adminId, displayName: "Operação", email: "op@example.test", role: "ADMIN", emailVerified: true } });
    if (path === "/admin/me/permissions") return route.fulfill({ json: { planGrants: opts.planGrants } });
    if (path === `/admin/psychologists/${psychId}/access-plan`) return route.fulfill({ json: state.view });
    if (path === "/admin/plans") return route.fulfill({ json: [
      { id: planId, code: "PROFESSIONAL", name: "Profissional", kind: "PAID", active: true, patient_limit: 30 },
      { id: "0199ac11-1000-7000-8000-0000000000a2", code: "BETA", name: "Beta", kind: "BETA", active: true, patient_limit: 4 },
    ] });
    if (request.method() !== "GET" && opts.onWrite) {
      const out = opts.onWrite(request.method(), path, request.postDataJSON());
      return route.fulfill({ status: out.status, json: out.json });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto(`/admin/psychologists/${psychId}`);
  await expect(page.getByRole("heading", { name: "Acesso e plano", level: 1 })).toBeVisible();
}
async function fillReason(scope: ReturnType<Page["locator"]>, text = justification) {
  await scope.getByLabel("Motivo").selectOption("COURTESY");
  await scope.getByLabel("Justificativa").fill(text);
}

test("without PLAN_GRANTS the area is read-only with a discreet explanation", async ({ page }) => {
  await setup(page, { planGrants: false, state: { view: view({ currentGrant: grant, patientLimit: { default: 4, individual: 8, effective: 8, activeRelationships: 3 } }) } });
  await expect(page.getByRole("heading", { name: "Plano e assinatura comercial" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Situação real do pagamento" })).toBeVisible();
  await expect(page.getByText("Sua conta não tem a permissão de gestão de planos.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Revogar concessão" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Nova concessão" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Definir limite" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remover limite personalizado" })).toBeDisabled();
  await expect(page.getByRole("form", { name: "Nova concessão de plano" })).toHaveCount(0);
});

test("creates a grant with defaults, validates 90 days and justification, and explains overlap", async ({ page }) => {
  const writes: Record<string, unknown>[] = [];
  let mode: "ok" | "overlap" | "forbidden" = "ok";
  const state = { view: view() };
  await setup(page, {
    planGrants: true, state,
    onWrite: (_m, path, body) => {
      if (!path.endsWith("/plan-grants")) return { status: 404, json: { code: "RESOURCE_NOT_FOUND" } };
      if (mode === "overlap") return { status: 409, json: { code: "GRANT_OVERLAP" } };
      if (mode === "forbidden") return { status: 403, json: { code: "PLAN_GRANTS_REQUIRED" } };
      writes.push(body ?? {});
      state.view = view({ currentGrant: grant });
      return { status: 201, json: { id: grantId } };
    },
  });
  const form = page.getByRole("form", { name: "Nova concessão de plano" });
  await expect(form.getByLabel("Plano").locator("option")).toHaveText(["Selecione o plano", "Profissional — até 30 pacientes"]);

  // Local validation: nothing is sent.
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(form.getByText("Selecione o plano a conceder.")).toBeVisible();
  await expect(form.getByText("Informe a justificativa.")).toBeVisible();
  await form.getByLabel("Plano").selectOption(planId);
  await fillReason(form, "curta");
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(form.getByText(/ao menos 10 caracteres/).first()).toBeVisible();
  const start = new Date(Date.now() + 86_400_000), end = new Date(start.getTime() + 91 * 86_400_000);
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  await fillReason(form);
  await form.getByLabel("Início").fill(local(start));
  await form.getByLabel("Fim").fill(local(end));
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(form.getByText(/no máximo 90 dias/)).toBeVisible();
  expect(writes).toHaveLength(0);

  // Backend conflicts are explained.
  await form.getByLabel("Fim").fill(local(new Date(start.getTime() + 10 * 86_400_000)));
  mode = "overlap";
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "se sobrepõe a este período" })).toBeVisible();
  mode = "forbidden";
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "permissão de gestão de planos (PLAN_GRANTS)" })).toBeVisible();

  // Defaults untouched: start and end are left to the backend.
  mode = "ok";
  await form.getByLabel("Início").fill(local(new Date()));
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(page.getByText("Concessão criada.")).toBeVisible();
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ planId, reasonCode: "COURTESY", justification });
  await expect(page.getByRole("button", { name: "Revogar concessão" })).toBeEnabled();
});

test("default start/end are omitted so the backend applies now and 30 days", async ({ page }) => {
  let sent: Record<string, unknown> | null = null;
  await setup(page, { planGrants: true, onWrite: (_m, _p, body) => { sent = body; return { status: 201, json: { id: grantId } }; } });
  const form = page.getByRole("form", { name: "Nova concessão de plano" });
  await form.getByLabel("Plano").selectOption(planId);
  await fillReason(form);
  await form.getByRole("button", { name: "Criar concessão" }).click();
  await expect(page.getByText("Concessão criada.")).toBeVisible();
  expect(sent).toEqual({ planId, reasonCode: "COURTESY", justification });
});

test("revoking requires explicit confirmation with reason and justification", async ({ page }) => {
  let revoked: Record<string, unknown> | null = null;
  const state = { view: view({ currentGrant: grant }) };
  await setup(page, { planGrants: true, state, onWrite: (_m, path, body) => {
    if (path === `/admin/plan-grants/${grantId}/revoke`) { revoked = body; state.view = view(); return { status: 204, json: null }; }
    return { status: 404, json: {} };
  } });
  await page.getByRole("button", { name: "Revogar concessão" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Revogar esta concessão?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Revogar concessão" }).click();
  await expect(dialog.getByText("Selecione o motivo.")).toBeVisible();
  expect(revoked).toBeNull();
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  expect(revoked).toBeNull();

  await page.getByRole("button", { name: "Revogar concessão" }).click();
  await fillReason(dialog, "Revogacao a pedido da profissional");
  await dialog.getByRole("button", { name: "Revogar concessão" }).click();
  await expect(page.getByText("Concessão revogada.")).toBeVisible();
  expect(revoked).toEqual({ reasonCode: "COURTESY", justification: "Revogacao a pedido da profissional" });
  await expect(page.getByText("Nenhuma concessão vigente.")).toBeVisible();
});

test("sets the patient limit (confirming reductions) and removes it", async ({ page }) => {
  const calls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  const state = { view: view({ patientLimit: { default: 4, individual: 10, effective: 10, activeRelationships: 6 } }) };
  await setup(page, { planGrants: true, state, onWrite: (method, path, body) => {
    calls.push({ method, path, body });
    if (path.endsWith("/patient-limit")) { state.view = view({ patientLimit: { default: 4, individual: Number(body?.limit), effective: Number(body?.limit), activeRelationships: 6 } }); return { status: 200, json: { effectiveLimit: Number(body?.limit) } }; }
    state.view = view(); return { status: 200, json: { effectiveLimit: 4 } };
  } });
  const form = page.getByRole("form", { name: "Definir limite personalizado de pacientes" });
  await form.getByLabel("Novo limite personalizado").fill("0");
  await fillReason(form);
  await form.getByRole("button", { name: "Definir limite" }).click();
  await expect(form.getByText(/entre 1 e 1000/)).toBeVisible();
  expect(calls).toHaveLength(0);

  // Reduction: explicit confirmation warning that links are not ended; cancelling sends nothing.
  await form.getByLabel("Novo limite personalizado").fill("5");
  await form.getByRole("button", { name: "Definir limite" }).click();
  const confirm = page.getByRole("alertdialog", { name: "Reduzir o limite para 5 pacientes?" });
  await expect(confirm).toContainText("vínculos existentes não são encerrados");
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  expect(calls).toHaveLength(0);
  await form.getByRole("button", { name: "Definir limite" }).click();
  await confirm.getByRole("button", { name: "Reduzir limite" }).click();
  await expect(page.getByText("Limite personalizado definido em 5 pacientes.")).toBeVisible();
  expect(calls[0]).toMatchObject({ method: "PUT", body: { limit: 5, reasonCode: "COURTESY", justification } });

  // An increase needs no confirmation.
  await form.getByLabel("Novo limite personalizado").fill("12");
  await fillReason(form);
  await form.getByRole("button", { name: "Definir limite" }).click();
  await expect(page.getByText("Limite personalizado definido em 12 pacientes.")).toBeVisible();

  await page.getByRole("button", { name: "Remover limite personalizado" }).click();
  const dialog = page.getByRole("alertdialog", { name: "Remover o limite personalizado?" });
  await expect(dialog).toContainText("não são encerrados");
  await fillReason(dialog, "Retorno ao limite padrao do plano");
  await dialog.getByRole("button", { name: "Remover limite" }).click();
  await expect(page.getByText("Limite personalizado removido.")).toBeVisible();
  expect(calls.at(-1)).toMatchObject({ method: "POST", path: `/admin/psychologists/${psychId}/patient-limit/clear`, body: { reasonCode: "COURTESY" } });
});

test("shows access denied and error states for the access-plan read", async ({ page }) => {
  await page.route("**/api/backend/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (path === "/me") return route.fulfill({ json: { id: adminId, displayName: "Operação", email: "op@example.test", role: "ADMIN", emailVerified: true } });
    if (path === "/admin/me/permissions") return route.fulfill({ json: { planGrants: true } });
    if (path === `/admin/psychologists/${psychId}/access-plan`) return route.fulfill({ status: 403, json: { code: "ACCESS_DENIED" } });
    return route.fulfill({ json: [] });
  });
  await page.goto(`/admin/psychologists/${psychId}`);
  await expect(page.getByText("Este conteúdo não está disponível para sua conta.")).toBeVisible();
  await expect(page.getByRole("form", { name: "Nova concessão de plano" })).toHaveCount(0);
});
