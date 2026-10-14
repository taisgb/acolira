import { test, expect, type Page } from "@playwright/test";
const token = "T".repeat(43);
async function mock(
  page: Page,
  {
    beta = false,
    existing = false,
    logged = false,
    wrong = false,
    state = "VALID",
  } = {},
) {
  let signed = logged;
  const calls: { path: string; body: Record<string, unknown> }[] = [];
  const role = beta ? "PSYCHOLOGIST" : "PATIENT";
  await page.route("**/api/session", async (route) => {
    const body = route.request().postDataJSON();
    calls.push({ path: "session", body });
    if (body.action === "refresh")
      return route.fulfill({
        status: 401,
        json: { code: "AUTHENTICATION_REQUIRED" },
      });
    signed = body.action !== "logout";
    await route.fulfill({ json: { ok: true } });
  });
  await page.route("**/api/backend/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(
      "/api/backend",
      "",
    );
    if (route.request().method() === "POST")
      calls.push({ path, body: route.request().postDataJSON() });
    if (path === "/me")
      return route.fulfill({
        status: signed ? 200 : 401,
        json: signed
          ? {
              id: "0199ac11-1000-7000-8000-000000000001",
              displayName: "Pessoa Teste",
              email:
                wrong && calls.every((c) => c.body.action !== "logout")
                  ? "other@example.test"
                  : "recipient@example.test",
              role,
              emailVerified: true,
            }
          : { code: "AUTHENTICATION_REQUIRED" },
      });
    if (path === "/invitations/resolve")
      return route.fulfill({
        json:
          state === "VALID"
            ? {
                state,
                type: beta ? "BETA" : "PATIENT",
                email: "recipient@example.test",
                hasAccount: existing,
                senderName: beta ? null : "João Silva",
              }
            : { state },
      });
    if (path === "/invitations/redeem")
      return route.fulfill({
        json: { id: "0199ac11-1000-7000-8000-000000000002" },
      });
    return route.fulfill({ json: [] });
  });
  await page.goto("/accept-invitation?token=" + token);
  return calls;
}
for (const beta of [false, true])
  for (const existing of [false, true])
    test(`${beta ? "beta" : "patient"} invitation completes with ${existing ? "existing" : "new"} account`, async ({
      page,
    }) => {
      const calls = await mock(page, { beta, existing });
      await expect(
        page.getByRole("heading", {
          name: beta
            ? "Convite para participar do Beta"
            : "Convite para seu acompanhamento",
        }),
      ).toBeVisible();
      await page
        .getByRole("button", {
          name: existing
            ? "Entrar e aceitar convite"
            : beta
              ? "Criar conta profissional"
              : "Criar conta e continuar",
          exact: true,
        })
        .click();
      await expect(page.getByLabel("E-mail do convite")).toHaveValue(
        "recipient@example.test",
      );
      await expect(page.getByLabel("E-mail do convite")).toHaveAttribute(
        "readonly",
        "",
      );
      if (!existing)
        await page.getByLabel("Como podemos chamar você?").fill("Pessoa");
      // The input name remains stable across login/registration wording changes.
      await page.locator('input[name="password"]').fill("synthetic-password");
      await page
        .getByRole("button", {
          name: existing
            ? "Entrar e aceitar convite"
            : "Criar conta e aceitar convite",
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/app$/);
      const auth = calls.find(
        (c) => c.body.action === (existing ? "login" : "register-invitation"),
      )!;
      expect(auth.body).not.toHaveProperty("role");
      expect(auth.body).not.toHaveProperty("plan");
      if (!existing) {
        expect(auth.body.token).toBe(token);
        expect(auth.body).not.toHaveProperty("email");
      } else
        expect(
          calls.find((c) => c.path === "/invitations/redeem")?.body,
        ).toEqual({ token });
    });
test("wrong active account can switch without reopening the invitation", async ({
  page,
}) => {
  await mock(page, { existing: true, logged: true, wrong: true });
  await expect(
    page.getByText("Você está conectado com outro e-mail. Este convite só pode ser aceito pela conta que o recebeu.", {
      exact: false,
    }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Trocar de conta" }).click();
  await page.getByLabel("Senha", { exact: true }).fill("synthetic-password");
  await page.getByRole("button", { name: "Entrar e aceitar convite" }).click();
  await expect(page).toHaveURL(/\/app$/);
});
for (const state of [
  "EXPIRED",
  "CANCELED",
  "ACCEPTED",
  "INVALID",
  "BETA_ENDED",
  "ROLE_MISMATCH",
  "ACCOUNT_SUSPENDED",
  "UNAVAILABLE",
])
  test(`invitation state ${state} has no acceptance action`, async ({
    page,
  }) => {
    await mock(page, { state });
    await expect(
      page.getByRole("link", { name: "Entrar na conta" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /aceitar convite/i }),
    ).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText(token);
  });
test("invitation is usable at mobile width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mock(page);
  await expect(
    page.getByRole("button", { name: "Criar conta e continuar" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/invitation-mobile.png",
    fullPage: true,
  });
});
