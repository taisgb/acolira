import { expect, test, type Page } from "@playwright/test";

const id = "0199ac11-1000-7000-8000-000000000001";
const storageKey = `acolira.sidebar.collapsed.${id}`;
const space = { professionalName: "Marina Silva", spaceName: "Marina Psicologia", welcomeMessage: "Seu espaço", guidance: "No seu ritmo", accentTheme: "PLUM", logoAvailable: false, hostname: null };

test.beforeEach(async ({ context, baseURL }) => {
  // These tests must only run on the explicitly supplied isolated server.
  expect(process.env.PLAYWRIGHT_BASE_URL).toBeTruthy();
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).toBe("127.0.0.1");
  // Page-level fixtures take precedence. Unmocked API calls never reach a BFF;
  // Next's own development transport remains untouched.
  await context.route("**/api/**", route => route.abort());
});

async function mock(page: Page, role: "PATIENT" | "PSYCHOLOGIST" | "ADMIN", userId = id) {
  await page.route("**/api/session", route => route.fulfill({ json: { ok: true } }));
  await page.route("**/api/backend/**", route => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    let value: unknown = [];
    if (path === "/me") value = { id: userId, role, displayName: "Pessoa de teste", email: "synthetic@example.test", emailVerified: true };
    if (path === "/patient/professional-space") value = space;
    if (path === "/me/professional-space") value = { ...space, enabled: true, active: true, customColorEnabled: false };
    if (path === "/psychologist/dashboard") value = { patientCount: 0, pendingInvitationCount: 0, recordCount24Hours: 0, assignedToolCount: 0, recordCount30Days: 0, noteCount7Days: 0, recentSharedNotes: [], patients: [], daily: [], timeZone: "America/Sao_Paulo", recent: [] };
    return route.fulfill({ json: value });
  });
}

for (const role of ["PATIENT", "PSYCHOLOGIST"] as const) {
  test(`${role}: routes, accent, keyboard toggle and active curve survive compact mode`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mock(page, role);
    await page.goto("/app");
    const sidebar = page.locator("#app-sidebar");
    await expect(sidebar).toBeVisible({ timeout: 15_000 });
    const navigation = sidebar.getByRole("navigation", { name: "Navegação principal" });
    const expected = role === "PATIENT"
      ? ["/app", "/app/historico", "/app/sessao", "/app/metas", "/app/ferramentas"]
      : ["/app", "/app/pacientes", "/app/convites", "/app/biblioteca", "/app/espaco", "/app/assinatura"];
    await expect(page.locator(".app-layout")).toHaveAttribute("data-sidebar", "expanded");
    await expect(page.locator(".app-layout")).toHaveCSS("--primary", "#70566d");
    expect(await navigation.locator("a").evaluateAll(links => links.map(link => link.getAttribute("href")))).toEqual(expected);
    const toggle = sidebar.getByRole("button", { name: "Recolher menu" });
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(sidebar.getByRole("button", { name: "Expandir menu" })).toBeFocused();
    await expect(sidebar.getByRole("button", { name: "Expandir menu" })).toHaveAttribute("aria-expanded", "false");
    await expect(sidebar).toHaveCSS("width", "76px");
    await expect(navigation.getByRole("link").first().locator("span")).toHaveCSS("width", "1px");
    if (role === "PATIENT") await expect(sidebar.locator(".patient-sidebar-powered-by")).toBeHidden();
    await expect(navigation.getByRole("link").first()).toHaveAttribute("title", role === "PATIENT" ? "Hoje" : "Visão geral");
    const active = navigation.locator('[aria-current="page"]');
    expect(await active.evaluate(link => getComputedStyle(link, "::before").boxShadow)).not.toBe("none");
    expect(await active.evaluate(link => getComputedStyle(link).backgroundColor)).toBe(await page.locator(".app-layout").evaluate(layout => getComputedStyle(layout).backgroundColor));
    await page.reload();
    await expect(sidebar).toBeVisible({ timeout: 15_000 });
    await expect(sidebar).toHaveCSS("width", "76px");
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe("1");
    await page.getByLabel(/Abrir menu da conta/).click();
    await page.getByRole("link", { name: "Perfil e configurações", exact: true }).click();
    await expect(page).toHaveURL(/\/app\/conta$/);
    await expect(page.locator(".app-layout")).toHaveCSS("--primary", "#70566d");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  });
}

test("tablet compaction and mobile drawer preserve keyboard focus and resize cleanup", async ({ page }) => {
  await mock(page, "PSYCHOLOGIST");
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto("/app");
  const sidebar = page.locator("#app-sidebar");
  for (const width of [1100, 821]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(sidebar).toHaveCSS("width", "76px");
    await expect(sidebar.getByRole("button", { name: "Recolher menu" })).toBeHidden();
    await expect(sidebar.getByRole("link", { name: "Pacientes", exact: true })).toHaveAttribute("title", "Pacientes");
  }
  for (const width of [820, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const menu = page.getByRole("button", { name: "Abrir menu", exact: true });
    await expect(sidebar).toBeHidden();
    await menu.click();
    const first = sidebar.getByRole("link", { name: "Visão geral", exact: true });
    await expect(first).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(sidebar.getByRole("link", { name: "Assinatura", exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await expect(menu).toHaveAttribute("aria-expanded", "false");
  }
  await page.getByRole("button", { name: "Abrir menu", exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".sidebar-overlay")).toHaveCount(0);
  await expect(page.locator("body")).not.toHaveCSS("overflow", "hidden");
});

test("patient mobile navigation remains visible without a sidebar drawer", async ({ page }) => {
  await mock(page, "PATIENT");
  for (const width of [768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/app/historico");
    await expect(page.locator("#app-sidebar")).toBeHidden();
    await expect(page.getByRole("navigation", { name: "Navegação do paciente" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Abrir menu", exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test("preference stays scoped to its account", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(key => localStorage.setItem(key, "1"), storageKey);
  await mock(page, "PATIENT", "second-account");
  await page.goto("/app");
  await expect(page.locator("#app-sidebar")).not.toHaveCSS("width", "76px");
  await page.getByRole("button", { name: "Recolher menu", exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("acolira.sidebar.collapsed.second-account"))).toBe("1");
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe("1");
});

test("blocked storage keeps preference usable in memory", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Storage blocked", "SecurityError"); } }));
  await mock(page, "PSYCHOLOGIST");
  await page.goto("/app");
  // Teclado: o indicador do Next em desenvolvimento cobre o canto inferior esquerdo e intercepta o clique.
  await page.getByRole("button", { name: "Recolher menu", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#app-sidebar")).toHaveCSS("width", "76px");
  await page.getByRole("button", { name: "Expandir menu", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#app-sidebar")).not.toHaveCSS("width", "76px");
});

test("storage changes synchronize between tabs", async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mock(page, "PSYCHOLOGIST");
  await page.goto("/app");
  const second = await context.newPage();
  await second.setViewportSize({ width: 1440, height: 900 });
  await mock(second, "PSYCHOLOGIST");
  await second.goto("/app");
  await page.getByRole("button", { name: "Recolher menu", exact: true }).click();
  await expect(second.locator("#app-sidebar")).toHaveCSS("width", "76px");
  await second.close();
});

test("admin keeps existing routes and layout without the curved treatment", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await mock(page, "ADMIN");
  await page.goto("/admin");
  const sidebar = page.locator("#app-sidebar");
  await expect(sidebar.getByRole("link", { name: "Auditoria", exact: true })).toHaveAttribute("href", "/admin/audit");
  await expect(sidebar.getByRole("link", { name: "Financeiro", exact: true })).toHaveAttribute("href", "/admin/financeiro");
  await expect(page.locator(".app-layout")).not.toHaveAttribute("data-sidebar", /.+/);
  await expect(sidebar.getByRole("button", { name: /Recolher menu|Expandir menu/ })).toHaveCount(0);
  await expect(sidebar).not.toHaveCSS("width", "76px");
});

test("forced colors and reduced motion preserve the active navigation state", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await mock(page, "PSYCHOLOGIST");
  await page.goto("/app");
  const active = page.locator('#app-sidebar nav a[aria-current="page"]');
  await expect(active).toHaveAccessibleName("Visão geral");
  expect(await active.evaluate(link => getComputedStyle(link, "::before").display)).toBe("none");
  await expect(active).toHaveCSS("transition-duration", "0s");
});
