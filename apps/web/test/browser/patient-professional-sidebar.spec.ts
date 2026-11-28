import { expect, test, type Page } from "@playwright/test";

const personId = "0199ac11-1000-7000-8000-000000000001";
const space = {
  professionalName: "Marina Silva",
  spaceName: "Marina Psicologia",
  welcomeMessage: "Um espaço de cuidado entre sessões.",
  guidance: "Registre suas emoções no seu ritmo.",
  accentTheme: "PLUM",
  logoAvailable: true,
  hostname: null,
};

async function mockAuthenticatedApp(page: Page, role: "PATIENT" | "PSYCHOLOGIST", linked = true) {
  await page.route("**/api/backend/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/backend", "");
    if (path === "/me") {
      return route.fulfill({ json: { id: personId, role, displayName: "Pessoa de teste", email: "test@example.test", emailVerified: true } });
    }
    if (path === "/patient/professional-space") {
      return route.fulfill({ json: linked ? space : null });
    }
    if (path === "/patient/professional-space/logo") {
      return route.fulfill({ contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aT0kAAAAASUVORK5CYII=", "base64") });
    }
    return route.fulfill({ json: [] });
  });
}

test("patient professional brand stays in the sidebar across all patient pages", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockAuthenticatedApp(page, "PATIENT");
  for (const path of ["/app", "/app/historico", "/app/sessao", "/app/ferramentas", "/app/conta", "/app/registro"]) {
    await page.goto(path);
    const sidebar = page.locator("#app-sidebar");
    await expect(sidebar.locator(".patient-home-sidebar-logo .space-image")).toBeVisible();
    await expect(sidebar.locator(".patient-home-sidebar-title")).toHaveText("Marina Psicologia");
    await expect(sidebar.locator(".patient-home-sidebar-subtitle")).toHaveText("com Marina Silva");
    // The preserved user topbar now carries the technology credit.
    await expect(page.getByLabel("Tecnologia Acolira")).toContainText("acolira");
    await expect(sidebar.locator(":scope > .brand")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  }
});

test("patient without linked space keeps Acolira navigation", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockAuthenticatedApp(page, "PATIENT", false);
  await page.goto("/app/historico");
  await expect(page.locator("#app-sidebar > .brand")).toContainText("acolira");
  await expect(page.locator("#app-sidebar .patient-home-sidebar-logo")).toHaveCount(0);
});

test("professional account sidebar is not rebranded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockAuthenticatedApp(page, "PSYCHOLOGIST");
  await page.goto("/app");
  await expect(page.locator("#app-sidebar > .brand")).toContainText("acolira");
  await expect(page.locator("#app-sidebar .patient-home-sidebar-logo")).toHaveCount(0);
});

test("patient Home banner spans the workspace and the professional logo does not shrink", async ({ page }) => {
  await mockAuthenticatedApp(page, "PATIENT");
  for (const viewport of [
    { width: 1024, height: 640 },
    { width: 1280, height: 720 },
    { width: 1600, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto("/app");
    await expect(page.locator(".patient-identity-featured")).toBeVisible();
    await expect(
      page.locator(".patient-identity-featured .patient-professional-hero")
    ).toBeVisible();

    const dimensions = await page.evaluate(() => {
      const banner = document.querySelector(".patient-identity-featured")!.getBoundingClientRect();
      const workspace = document.querySelector(".workspace")!.getBoundingClientRect();
      const brand = document.querySelector(".patient-home-sidebar-brand")!.getBoundingClientRect();
      const logo = document.querySelector(".patient-home-sidebar-logo")!.getBoundingClientRect();
      const nav = document.querySelector("#app-sidebar nav")!.getBoundingClientRect();
      return { bannerLeft: banner.left, bannerRight: banner.right, workspaceLeft: workspace.left,
        workspaceRight: workspace.right, logoWidth: logo.width, logoHeight: logo.height,
        brandBottom: brand.bottom, navTop: nav.top, pageWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth };
    });
    expect(Math.abs(dimensions.bannerLeft - dimensions.workspaceLeft)).toBeLessThanOrEqual(2);
    expect(Math.abs(dimensions.bannerRight - dimensions.workspaceRight)).toBeLessThanOrEqual(2);
    if (viewport.width <= 1100) expect(dimensions.logoWidth).toBe(44);
    else expect(dimensions.logoWidth).toBeGreaterThanOrEqual(74);
    expect(Math.abs(dimensions.logoWidth - dimensions.logoHeight)).toBeLessThanOrEqual(1);
    expect(dimensions.brandBottom).toBeLessThanOrEqual(dimensions.navTop + 1);
    expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth + 1);
  }
});

test("patient Home fits mobile screens without horizontal overflow", async ({ page }) => {
  await mockAuthenticatedApp(page, "PATIENT");
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/app");
    await expect(page.locator(".patient-identity-featured")).toBeVisible();
    await expect(page.locator(".patient-mobile-brand .mobile-space-mark")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  }
});
