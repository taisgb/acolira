import { expect, test, type Page } from "@playwright/test";

const space = { professionalName: "Marina Silva", spaceName: "Marina Psicologia", welcomeMessage: "Seu espaço", guidance: "No seu ritmo", accentTheme: "PLUM", logoAvailable: true, hostname: null };
async function setup(page: Page) {
  const state = { calls: 0, delay: 600, response: 200, linked: true, userId: "patient-a" };
  await page.route("**/api/session", route => route.fulfill({ json: {} }));
  await page.route("**/api/backend/**", async route => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (path === "/me") return route.fulfill({ json: { id: state.userId, role: "PATIENT", displayName: "Paciente", email: "patient@example.test", emailVerified: true } });
    if (path === "/patient/professional-space") {
      state.calls++;
      const status = state.response, json = status === 200 ? state.linked ? space : null : { code: "ACCESS_DENIED" };
      await new Promise(resolve => setTimeout(resolve, state.delay));
      return route.fulfill({ status, json });
    }
    if (path.endsWith("/logo")) return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="5"/></svg>' });
    return route.fulfill({ json: [] });
  });
  await page.addInitScript(() => {
    const observations = { standardBrand: false, lostIdentity: false, watchIdentity: false };
    Object.assign(window, { identityObservations: observations });
    new MutationObserver(() => {
      if (document.querySelector("#app-sidebar > .brand")) observations.standardBrand = true;
      if (observations.watchIdentity && !document.querySelector(".patient-home-sidebar-title")) observations.lostIdentity = true;
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  return state;
}

test("slow identity never flashes default brand and survives all patient navigation", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/app");
  await expect(page.locator(".patient-home-sidebar-title")).toHaveText(space.spaceName);
  expect(state.calls).toBe(1); // Shell, Home and authorization use one response.
  await page.evaluate(() => {
    Object.assign(window, { originalSidebar: document.querySelector("#app-sidebar") });
    (window as unknown as { identityObservations: { watchIdentity: boolean } }).identityObservations.watchIdentity = true;
  });
  for (const name of ["Histórico", "Sessão", "Metas", "Ferramentas", "Início"]) {
    const calls = state.calls;
    await page.getByRole("navigation", { name: "Navegação principal", exact: true }).getByRole("link", { name, exact: true }).click();
    await expect.poll(() => state.calls).toBe(calls + 1);
    await expect(page.locator(".patient-home-sidebar-title")).toHaveText(space.spaceName);
    await expect(page.locator(".app-layout")).toHaveCSS("--primary", "#70566d");
    expect(await page.evaluate(() => document.querySelector("#app-sidebar") === (window as unknown as { originalSidebar: Element }).originalSidebar)).toBe(true);
  }
  expect(await page.evaluate(() => (window as unknown as { identityObservations: unknown }).identityObservations)).toMatchObject({ standardBrand: false, lostIdentity: false });
});

test("authorization loss removes identity and transient failure preserves authorized branding", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/app/historico");
  await expect(page.locator(".patient-home-sidebar-title")).toHaveText(space.spaceName);
  state.response = 503;
  await page.getByRole("navigation", { name: "Navegação principal", exact: true }).getByRole("link", { name: "Sessão", exact: true }).click();
  await page.waitForResponse(r => r.url().endsWith("/patient/professional-space") && r.status() === 503);
  await expect(page.locator(".patient-home-sidebar-title")).toHaveText(space.spaceName);
  state.response = 403;
  await page.getByRole("navigation", { name: "Navegação principal", exact: true }).getByRole("link", { name: "Metas", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Não foi possível abrir seu espaço" })).toBeVisible();
  await expect(page.locator(".patient-home-sidebar-title")).toHaveCount(0);
  await expect(page.locator("#app-sidebar > .brand")).toHaveCount(0);
});

test("logout discards in-flight identity and empty is the only default patient brand", async ({ page }) => {
  const state = await setup(page);
  await page.goto("/app/historico");
  await expect(page.locator(".patient-home-sidebar-title")).toHaveText(space.spaceName);
  await page.getByRole("navigation", { name: "Navegação principal", exact: true }).getByRole("link", { name: "Sessão", exact: true }).click();
  await page.evaluate(() => window.dispatchEvent(new Event("acolira:signed-out")));
  await expect(page.locator("#app-sidebar")).toHaveCount(0);
  await page.waitForTimeout(700); // A stale completed request cannot restore the identity.
  await expect(page.locator(".patient-home-sidebar-title")).toHaveCount(0);
  state.linked = false;
  state.userId = "patient-b";
  await page.getByLabel("E-mail", { exact: true }).fill("second@example.test");
  await page.getByLabel("Senha", { exact: true }).fill("test-password-only");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.locator("#app-sidebar > .brand")).toBeVisible();
  await expect(page.locator(".patient-home-sidebar-title")).toHaveCount(0);
});
