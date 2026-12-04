import { test, expect, type Page } from "@playwright/test";

test.use({ timezoneId: "America/Sao_Paulo" });

async function setup(page: Page, profile: Record<string, unknown>) {
  const mutations: { method: string; path: string; body: unknown }[] = [];
  await page.route("**/api/session", (route) =>
    route.fulfill({ status: 401, json: { code: "AUTHENTICATION_REQUIRED" } }),
  );
  await page.route("**/api/backend/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/backend", "");
    if (req.method() !== "GET") {
      mutations.push({ method: req.method(), path, body: req.postDataJSON() });
      return route.fulfill({
        status: 200,
        json: { timeZone: "America/Sao_Paulo", source: "DEVICE" },
      });
    }
    if (path === "/me")
      return route.fulfill({
        status: 200,
        json: {
          id: "0199ac11-1000-7000-8000-000000000001",
          role: "PSYCHOLOGIST",
          displayName: "Pessoa Teste",
          email: "fixture@example.test",
          emailVerified: true,
          ...profile,
        },
      });
    if (path === "/psychologist/patients/overview")
      return route.fulfill({
        status: 200,
        json: {
          total: 0,
          counts: { all: 0, withRecords: 0, withoutRecords: 0 },
          patients: [],
        },
      });
    return route.fulfill({ status: 200, json: [] });
  });
  await page.goto("/app/conta");
  await expect(
    page.getByRole("heading", { name: "Perfil e configurações" }),
  ).toBeVisible();
  return mutations;
}

const timeZoneCalls = (m: { method: string; path: string }[]) =>
  m.filter((r) => r.path === "/me/time-zone");

test("sem fuso no perfil, envia exatamente um PUT DEVICE mesmo navegando e trocando a visibilidade", async ({
  page,
}) => {
  const mutations = await setup(page, {});
  await expect.poll(() => timeZoneCalls(mutations).length).toBe(1);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/pacientes$/);
  await page.getByLabel(/Abrir menu da conta/).click();
  await page
    .getByRole("link", { name: "Perfil e configurações", exact: true })
    .click();
  await expect(page).toHaveURL(/\/app\/conta$/);
  for (let i = 0; i < 2; i++)
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
  // Dá tempo a uma eventual requisição repetida antes de contar.
  await page.waitForTimeout(500);
  expect(timeZoneCalls(mutations)).toEqual([
    {
      method: "PUT",
      path: "/me/time-zone",
      body: { source: "DEVICE", timeZone: "America/Sao_Paulo" },
    },
  ]);
});

test("com ajuste manual no perfil, não envia nenhum PUT de fuso", async ({
  page,
}) => {
  const mutations = await setup(page, {
    timeZone: "America/Manaus",
    timeZoneSource: "MANUAL",
  });
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/pacientes$/);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange")),
  );
  await page.waitForTimeout(500);
  expect(timeZoneCalls(mutations)).toEqual([]);
});
