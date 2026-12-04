import { test, expect, type Page } from "@playwright/test";
const patientId = "0199ac11-1000-7000-8000-000000000001";
const emotions = [
  ["Alegria", "JOY"],
  ["Tranquilidade", "TRANQUILITY"],
  ["Ansiedade", "ANXIETY"],
  ["Tristeza", "SADNESS"],
  ["Raiva", "ANGER"],
  ["Medo", "FEAR"],
  ["Culpa", "GUILT"],
  ["Frustração", "FRUSTRATION"],
  ["Vergonha", "SHAME"],
  ["Solidão", "LONELINESS"],
  ["Esperança", "HOPE"],
  ["Alívio", "RELIEF"],
].map(([name, code], i) => ({
  id: `0199ac11-1000-7000-8000-${String(i + 10).padStart(12, "0")}`,
  name,
  code,
  variants: [],
}));
// Painel da psicóloga no contrato atual: série diária completa de 30 dias no fuso informado.
function dashboardFixture() {
  const timeZone = "America/Sao_Paulo";
  const day = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  const daily = Array.from({ length: 30 }, (_, i) => ({
    date: day.format(new Date(Date.now() - (29 - i) * 86_400_000)),
    recordCount: 0,
    meanIntensity: null,
  }));
  return {
    patientCount: 1,
    pendingInvitationCount: 0,
    recordCount24Hours: 0,
    assignedToolCount: 0,
    recordCount30Days: 0,
    noteCount7Days: 0,
    recentSharedNotes: [],
    patients: [{ id: patientId, displayName: "Pessoa de teste", lastRecordedAt: null, recordsThisWeek: 0 }],
    daily,
    timeZone,
    recent: [],
  };
}
async function mock(page: Page, role = "PATIENT", authenticated = true) {
  const records: unknown[] = [];
  let signedIn = authenticated;
  await page.route("**/api/session", async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === "login" || body.action === "admin-login")
      signedIn = true;
    if (body.action === "logout") signedIn = false;
    await route.fulfill({
      status: body.action === "refresh" && !signedIn ? 401 : 200,
      json: signedIn ? { ok: true } : { code: "AUTHENTICATION_REQUIRED" },
    });
  });
  await page.route("**/api/backend/**", async (route) => {
    const request = route.request(),
      path = new URL(request.url()).pathname.replace("/api/backend", "");
    let value: unknown = [];
    if (path === "/me") {
      if (!signedIn)
        return route.fulfill({
          status: 401,
          json: { code: "AUTHENTICATION_REQUIRED" },
        });
      value = {
        id: patientId,
        displayName: "Marina Teste",
        email: "fixture@example.test",
        role,
        emailVerified: true,
      };
    } else if (path === "/patient/professional-space") value = null;
    else if (path === "/me/professional-space") value = { spaceName: null, welcomeMessage: null, accentTheme: "SAGE", logoAvailable: false, slug: null, hostname: null, enabled: role === "PSYCHOLOGIST", active: false, publicBio: null, guidance: null, registration: null, showCrp: false, showBio: false, siteUrl: null, schedulingUrl: null, whatsappUrl: null, instagramUrl: null };
    else if (path === "/emotions") value = emotions;
    else if (path === "/emotional-records") {
      if (request.method() === "POST") {
        const body = request.postDataJSON();
        records.unshift({ ...body, id: crypto.randomUUID(), version: 1 });
        value = records[0];
      } else value = records;
    } else if (path === "/psychologist/patients")
      value = [
        {
          id: patientId,
          displayName: "Pessoa de teste",
          relationshipId: patientId,
        },
      ];
    else if (path.startsWith("/relationships/"))
      value = { id: patientId, status: "ACTIVE", startedAt: "2026-01-05T12:00:00Z", historyAccessFrom: "2026-01-05T12:00:00Z" };
    else if (path === "/psychologist/dashboard") value = dashboardFixture();
    else if (path === "/psychologist/attention")
      value = { total: 1, items: [{ patientId, displayName: "Pessoa de teste", referenceAt: null, reasons: [{ code: "NEVER_RECORDED", linkedDays: 12 }] }] };
    else if (path.startsWith("/psychologist/patients/"))
      return route.fulfill({ status: 403, json: { code: "ACCESS_DENIED" } });
    else if (path === "/subscriptions/me")
      value = {
        plan_code: "PROFESSIONAL",
        plan_name: "Profissional",
        status: "ACTIVE",
        current_period_end: "2026-11-01T00:00:00Z",
        current_checkout_id: null,
      };
    else if (path === "/admin/overview")
      value = {
        patients: 12,
        psychologists: 3,
        activeRelationships: 10,
        currentTrials: 1,
        betaSubscriptions: 1,
        guestSubscriptions: 0,
        activePaidSubscriptions: 2,
        contractedMrrCents: 17980,
      };
    else if (path === "/auth/register") value = { status: "accepted" };
    await route.fulfill({ status: 200, json: value });
  });
}
/** Percorre as três etapas do cadastro: perfil, nome com pronomes e acesso. */
async function completeRegistration(page: Page, profile: string, email: string) {
  // O nome acessível do cartão inclui a descrição; casa só o começo para não confundir os perfis.
  await page.getByRole("radio", { name: new RegExp(`^${profile.replace(/[()]/g, "\\$&")}`) }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Nome", { exact: true }).fill("Marina");
  await page.getByLabel("Sobrenome", { exact: true }).fill("Souza");
  await page.getByRole("radio", { name: "Ela/dela" }).check();
  if (profile.startsWith("Psic")) {
    await page.getByLabel("CRP", { exact: true }).fill("123456");
    await page.getByLabel("UF", { exact: true }).selectOption("SP");
  }
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Criar senha", { exact: true }).fill("password-example");
  await page.getByLabel("Confirmar senha", { exact: true }).fill("password-example");
  await page.getByRole("checkbox", { name: /Li e aceito/ }).check();
  await page.getByRole("button", { name: "Criar conta" }).click();
}
test("public registration remains accessible and login opens the patient workspace", async ({
  page,
}) => {
  await mock(page, "PATIENT", false);
  await page.goto("/entrar");
  await expect(
    page.getByRole("heading", { name: "Acesse sua conta" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/acolira-login-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: "Criar conta" }).click();
  await expect(
    page.getByRole("heading", { name: "Como você vai usar o Acolira?" }),
  ).toBeVisible();
  await completeRegistration(page, "Paciente", "fixture@example.test");
  await expect(page).toHaveURL(/\/entrar\?cadastro=recebido$/);
  await expect(page.getByRole("status")).toContainText(
    "Entre com seu e-mail e senha para continuar",
  );
  await expect(page.getByRole("button", { name: "Criar conta" })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("heading", { name: "Acesse sua conta" }),
  ).toBeVisible();
  await page.getByLabel("E-mail", { exact: true }).fill("fixture@example.test");
  await page.locator('input[name="password"]').fill("password-example");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(
    page.getByRole("heading", { name: "Olá, Marina." }),
  ).toBeVisible();
});
test("psychologist registration opens login only after acceptance", async ({
  page,
}) => {
  await mock(page, "PSYCHOLOGIST", false);
  let status = 503;
  await page.route("**/api/backend/auth/register", async (route) => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({
      role: "PSYCHOLOGIST",
      firstName: "Marina",
      lastName: "Souza",
      pronouns: "SHE_HER",
      crpNumber: "123456",
      crpUf: "SP",
      termsAccepted: true,
    });
    expect(body).not.toHaveProperty("displayName");
    expect(body).not.toHaveProperty("confirmPassword");
    await route.fulfill({
      status,
      json:
        status === 202
          ? { status: "accepted" }
          : { code: "SERVICE_UNAVAILABLE" },
    });
  });
  await page.goto("/cadastro");
  await completeRegistration(page, "Psicóloga(o)", "professional@example.test");
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/cadastro$/);
  status = 202;
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page).toHaveURL(/\/entrar\?cadastro=recebido$/);
  await expect(
    page.getByRole("button", { name: "Entrar" }),
  ).toBeVisible();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("");
});

test("patient creates a record with the official emotion ID and chosen intensity", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/app");
  await expect(page.getByRole("button", { name: "Alegria" })).toHaveCount(0);
  await page.getByRole("link", { name: "Registrar emoção" }).click();
  await page.getByRole("button", { name: "Alegria", exact: false }).click();
  await expect(page.getByLabel("O que estava acontecendo? (opcional)")).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Intensidade 4 de 5" }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page
    .getByLabel("O que estava acontecendo? (opcional)")
    .fill("Relato sintético para teste.");
  await page.getByRole("checkbox", { name: "Trabalho" }).check();
  await page.getByRole("button", { name: "Continuar" }).click();
  const posted = page.waitForRequest(
    (r) =>
      r.url().includes("/api/backend/emotional-records") &&
      r.method() === "POST",
  );
  await page.getByRole("button", { name: "Salvar registro" }).click();
  const body = (await posted).postDataJSON();
  expect(body.emotionId).toBe(emotions[0].id);
  expect(body.intensity).toBe(4);
  expect(body.contextTags).toEqual(["WORK"]);
  expect(body.clientGeneratedId).toMatch(/-7[0-9a-f]{3}-/);
  await expect(
    page.getByRole("status").filter({ hasText: "Registro salvo" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/acolira-patient-desktop.png",
    fullPage: true,
  });
});
test("session text clearly states visibility and does not offer optional sharing", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/app/sessao");
  // Sem vínculo ativo o texto afirma que nada é compartilhado.
  await expect(
    page.getByText("Seus registros permanecem disponíveis para você. Não há vínculo profissional ativo para compartilhamento."),
  ).toBeVisible();
  // Com vínculo ativo o texto informa a condição do compartilhamento.
  await page.route("**/api/backend/relationships?*", (route) =>
    route.fulfill({ status: 200, json: [{ id: patientId, status: "ACTIVE" }] }),
  );
  await page.reload();
  await expect(
    page.getByText(/Seus registros ficam disponíveis para .* enquanto houver vínculo ativo e autorização de acesso\./),
  ).toBeVisible();
  await expect(
    page.getByText("Compartilhar com a psicóloga", { exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Anotação", { exact: true })
    .fill("Assunto sintético.");
  const posted = page.waitForRequest(
    (r) =>
      r.url().includes("/api/backend/session-items") && r.method() === "POST",
  );
  await page.getByRole("button", { name: "Salvar assunto" }).click();
  expect((await posted).postDataJSON().content).toBe("Assunto sintético.");
});
test("professional sees patients and an authorization error never renders clinical content", async ({
  page,
}) => {
  await mock(page, "PSYCHOLOGIST");
  await page.goto("/app");
  await expect(page.getByText("Pessoa de teste")).toBeVisible();
  await page.screenshot({
    path: "test-results/acolira-professional-desktop.png",
    fullPage: true,
  });
  await page.getByRole("link", { name: /Pessoa de teste/ }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Não foi possível carregar os indicadores" }),
  ).toBeVisible();
  await expect(page.getByText("Relato sintético para teste.")).toHaveCount(0);
});
test("admin home shows operational metrics and blocks patient screens", async ({
  page,
}) => {
  await mock(page, "ADMIN");
  await page.goto("/admin");
  await expect(page.getByText("MRR contratado")).toBeVisible();
  await expect(page.getByText("Participantes Beta")).toBeVisible();
  await expect(
    page.getByRole("navigation").getByText("Meu histórico"),
  ).toHaveCount(0);
  await page.goto("/app/historico");
  await expect(
    page.getByRole("heading", { name: "Página indisponível" }),
  ).toBeVisible();
});
test("mobile navigation opens and the workspace has no horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await page.goto("/app");
  await expect(
    page.getByRole("heading", { name: "Olá, Marina." }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/acolira-patient-mobile.png",
    fullPage: true,
  });
  const patientNav = page.getByRole("navigation", { name: "Navegação do paciente" });
  await expect(patientNav).toBeVisible();
  await patientNav.getByRole("link", { name: "Histórico", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Meu histórico" }),
  ).toBeVisible();
});
test("an uncertain checkout survives reload and recovers without another creation", async ({
  page,
}) => {
  await mock(page, "PSYCHOLOGIST");
  let creates = 0;
  const priceId = "0199ac11-1000-7000-8000-000000000111";
  await page.route("**/api/backend/plans", (r) =>
    r.fulfill({
      json: [
        {
          id: priceId,
          code: "ESSENTIAL",
          name: "Essencial",
          patient_limit: 10,
          features: {},
          prices: [{ id: priceId, amount: 4990, billingCycle: "MONTHLY" }],
        },
      ],
    }),
  );
  await page.route("**/api/backend/billing/checkouts", (r) => {
    creates++;
    return r.fulfill({
      status: 503,
      json: { code: "CHECKOUT_RECONCILIATION_REQUIRED" },
    });
  });
  await page.route("**/api/backend/billing/checkouts/by-key/*", (r) =>
    r.fulfill({ json: { id: priceId, url: null } }),
  );
  await page.route("**/api/backend/billing/checkouts/*/reconcile", (r) =>
    r.fulfill({
      json: {
        id: priceId,
        url: "https://www.mercadopago.com.br/subscriptions/checkout?fixture=1",
      },
    }),
  );
  await page.goto("/app/assinatura");
  await page.getByRole("button", { name: "Escolher este plano" }).click();
  await expect(
    page.getByRole("button", { name: "Consultar checkout existente" }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole("button", { name: "Consultar checkout existente" })
    .click();
  await expect(
    page.getByRole("link", { name: "Ir para pagamento" }),
  ).toBeVisible();
  expect(creates).toBe(1);
});

test("keyboard access reaches content and tool tabs follow the ARIA tab pattern", async ({ page }) => {
  await mock(page);
  await page.goto("/app");
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Pular para o conteúdo principal" });
  await expect(skipLink).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#conteudo")).toBeFocused();

  await page.goto("/app/ferramentas");
  const available = page.getByRole("tab", { name: /^Práticas autoguiadas/ });
  const sessions = page.getByRole("tab", { name: /^Atividade indicada/ });
  await available.focus();
  await page.keyboard.press("ArrowRight");
  await expect(sessions).toBeFocused();
  await expect(sessions).toHaveAttribute("aria-selected", "true");
});

test("professional mobile drawer closes with Escape and returns focus", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page, "PSYCHOLOGIST");
  await page.goto("/app");
  const menu = page.getByRole("button", { name: "Abrir menu" });
  await menu.click();
  // There are two "Fechar menu" buttons (toggle and overlay); only the toggle exposes aria-expanded.
  await expect(page.locator('.mobile-bar button[aria-controls="app-sidebar"]')).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Abrir menu" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Abrir menu" })).toHaveAttribute("aria-expanded", "false");
});
