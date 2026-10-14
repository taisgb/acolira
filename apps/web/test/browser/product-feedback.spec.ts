import { expect, test, type Page } from "@playwright/test";

const userId = "0199ac11-1000-7000-8000-000000000001";
const feedbackId = "0199ac11-1000-7000-8000-000000000099";

async function mockUser(page: Page, role: "PATIENT" | "PSYCHOLOGIST" | "ADMIN") {
  await page.route("**/api/backend/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/backend", "");
    if (path === "/me") {
      return route.fulfill({
        json: {
          id: userId,
          displayName: role === "ADMIN" ? "Operação" : "Pessoa Beta",
          email: "beta@example.test",
          role,
          emailVerified: true,
        },
      });
    }
    if (path === "/patient/professional-space") return route.fulfill({ json: null });
    return route.fulfill({ json: [] });
  });
}

test("patient sends beta feedback without client-controlled identity fields", async ({ page }) => {
  await mockUser(page, "PATIENT");
  let submitted: Record<string, unknown> | null = null;
  await page.route("**/api/backend/feedback", async (route) => {
    submitted = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      json: { id: feedbackId, status: "NEW", createdAt: new Date().toISOString() },
    });
  });

  await page.goto("/app/conta");
  await page.getByRole("button", { name: "Enviar feedback do beta" }).click();
  await expect(page.getByRole("dialog", { name: "Conte como foi sua experiência" })).toBeVisible();
  await page.getByLabel("Tipo de feedback").selectOption("CONFUSING");
  await page.getByLabel("O que você gostaria de contar?").fill("A navegação desta tela ficou confusa para mim.");
  await page.getByRole("switch", { name: "Autorizar contato sobre este feedback" }).click();
  await page.getByRole("dialog", { name: "Conte como foi sua experiência" })
    .getByRole("button", { name: "Enviar feedback", exact: true }).click();

  await expect(page.getByRole("status").filter({ hasText: "Feedback recebido" })).toBeVisible();
  expect(submitted).toMatchObject({
    category: "CONFUSING",
    message: "A navegação desta tela ficou confusa para mim.",
    route: "/app/conta",
    contactAllowed: true,
    clientVersion: expect.stringMatching(/^web-/),
  });
  expect(submitted).not.toHaveProperty("userId");
  expect(submitted).not.toHaveProperty("status");
});

test("admin triages beta feedback and can update its status", async ({ page }) => {
  await mockUser(page, "ADMIN");
  const rows = [
    {
      id: feedbackId,
      userId,
      userRole: "PATIENT",
      category: "BUG",
      message: "O botão não respondeu na primeira tentativa.",
      route: "/app/historico",
      clientVersion: "web-0.1.0",
      contactAllowed: true,
      status: "NEW",
      createdAt: "2026-10-07T18:00:00.000Z",
      updatedAt: "2026-10-07T18:00:00.000Z",
    },
  ];
  let patched: Record<string, unknown> | null = null;

  await page.route("**/api/backend/admin/feedback**", async (route) => {
    if (route.request().method() === "PATCH") {
      patched = route.request().postDataJSON();
      rows[0].status = String(patched?.status);
      return route.fulfill({ status: 204, body: "" });
    }
    await route.fulfill({ json: rows });
  });

  await page.goto("/admin/feedback");
  await expect(page.getByRole("heading", { name: "Feedback do beta" })).toBeVisible();
  await expect(page.getByText("O botão não respondeu na primeira tentativa.")).toBeVisible();
  await page.getByLabel(`Status do feedback ${feedbackId}`).selectOption("REVIEWING");
  await expect.poll(() => patched).toEqual({ status: "REVIEWING" });
});
