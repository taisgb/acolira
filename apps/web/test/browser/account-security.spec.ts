import { test, expect, type Page } from "@playwright/test";

const secret = "synthetic-current-password";
const nextSecret = "synthetic-new-password";
async function setup(page: Page, failure = false) {
  const requests: { path: string; body: Record<string, unknown> }[] = [];
  let signedIn = true;
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (String(value).includes("synthetic-"))
        throw Error("Credential storage attempted");
      return original.call(this, key, value);
    };
  });
  await page.route("**/api/session", (route) =>
    route.fulfill({ status: 401, json: { code: "AUTHENTICATION_REQUIRED" } }),
  );
  await page.route("**/api/backend/**", async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.replace("/api/backend", "");
    if (req.method() !== "GET") {
      requests.push({ path, body: req.postDataJSON() });
      if (failure)
        return route.fulfill({
          status: 403,
          json: { code: "INVALID_CREDENTIALS" },
        });
      if (path === "/auth/password" || path === "/me/close-account")
        signedIn = false;
      return route.fulfill({ status: 200, json: { status: "accepted" } });
    }
    if (path === "/me")
      return route.fulfill({
        status: signedIn ? 200 : 401,
        json: signedIn
          ? {
              id: "0199ac11-1000-7000-8000-000000000001",
              role: "PSYCHOLOGIST",
              displayName: "Pessoa Teste",
              email: "fixture@example.test",
              emailVerified: true,
              timeZone: "America/Sao_Paulo",
              timeZoneSource: "MANUAL",
            }
          : { code: "AUTHENTICATION_REQUIRED" },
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
  return requests;
}
// Sensitive account forms stay unmounted until the corresponding disclosure opens.
async function openAccountPanel(page: Page, title: string) {
  const trigger = page.locator(".account-detail-trigger").filter({
    has: page.getByText(title, { exact: true }),
  });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") await trigger.click();
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}
const formFor = (page: Page, name: string) =>
  page
    .locator("form")
    .filter({ has: page.getByRole("button", { name, exact: true }) });

test("account starts empty, profile excludes credentials, route navigation clears secrets", async ({
  page,
}) => {
  const requests = await setup(page);
  for (const input of await page.locator('input[type="password"]').all())
    await expect(input).toHaveValue("");
  await openAccountPanel(page, "Desativar conta");
  await expect(page.getByRole("checkbox")).not.toBeChecked();
  await openAccountPanel(page, "Segurança");
  for (const input of await page.locator('input[name="currentPassword"]').all())
    await expect(input).toHaveAttribute("autocomplete", "off");
  await expect(page.locator('input[name="newPassword"]')).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  // The account settings are an exclusive disclosure: opening Security closes Profile.
  await openAccountPanel(page, "Perfil");
  await page.getByRole("button", { name: "Salvar perfil", exact: true }).click();
  await expect.poll(() => requests.length).toBe(1);
  expect(requests[0]).toEqual({
    path: "/me",
    body: { displayName: "Pessoa Teste" },
  });
  await openAccountPanel(page, "Alterar e-mail");
  await formFor(page, "Solicitar alteração")
    .locator('[name="currentPassword"]')
    .fill(secret);
  await page.getByRole("link", { name: "Pacientes", exact: true }).click();
  await expect(page).toHaveURL(/\/app\/pacientes$/);
  await expect(
    page.getByRole("heading", { name: "Pacientes", exact: true }),
  ).toBeVisible();
  await page.getByLabel(/Abrir menu da conta/).click();
  await page
    .getByRole("link", { name: "Perfil e configurações", exact: true })
    .click();
  for (const input of await page.locator('input[type="password"]').all())
    await expect(input).toHaveValue("");
  expect(
    await page.evaluate(() =>
      JSON.stringify({ ...localStorage, ...sessionStorage }),
    ),
  ).not.toContain(secret);
  expect(page.url()).not.toContain(secret);
  expect(JSON.stringify(await page.context().cookies())).not.toContain(secret);
});

for (const failure of [false, true]) {
  test(`email change clears reauthentication after ${failure ? "failure" : "success"}`, async ({
    page,
  }) => {
    const requests = await setup(page, failure);
    await openAccountPanel(page, "Alterar e-mail");
    const form = formFor(page, "Solicitar alteração");
    await form.getByLabel("Novo e-mail").fill("new@example.test");
    await form.getByLabel("Senha atual").fill(secret);
    await form.getByRole("button").click();
    await expect(form.getByLabel("Senha atual")).toHaveValue("");
    expect(requests).toEqual([
      {
        path: "/me/email-change/request",
        body: { newEmail: "new@example.test", currentPassword: secret },
      },
    ]);
    await expect(page.locator("main")).not.toContainText(secret);
  });
  test(`password change clears both fields after ${failure ? "failure" : "success"}`, async ({
    page,
  }) => {
    const requests = await setup(page, failure);
    await openAccountPanel(page, "Segurança");
    const form = formFor(page, "Alterar senha");
    await form.getByLabel("Senha atual").fill(secret);
    await form.getByLabel("Nova senha").fill(nextSecret);
    await form.getByRole("button").click();
    await expect.poll(() => requests.length).toBe(1);
    expect(requests[0]).toEqual({
      path: "/auth/password",
      body: { currentPassword: secret, newPassword: nextSecret },
    });

    if (failure) {
      await expect(form.getByLabel("Senha atual")).toHaveValue("");
      await expect(form.getByLabel("Nova senha")).toHaveValue("");
    } else {
      await expect(page).toHaveURL(/\/entrar$/);
      await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("");
      await expect(page.getByLabel("Senha", { exact: true })).toHaveAttribute(
        "autocomplete",
        "current-password",
      );
    }
  });
}

test("deactivation requires password and consent, then clears both on failure", async ({
  page,
}) => {
  const requests = await setup(page, true);
  await openAccountPanel(page, "Desativar conta");
  const form = formFor(page, "Desativar acesso");
  await form.getByRole("button").click();
  expect(requests).toHaveLength(0);
  await form.getByLabel("Confirme sua senha").fill(secret);
  await form.getByRole("button").click();
  expect(requests).toHaveLength(0);
  await form.getByRole("checkbox").check();
  await form.getByRole("button").click();
  await page.getByRole("alertdialog", { name: "Desativar sua conta?" })
    .getByRole("button", { name: "Desativar acesso" }).click();
  await expect(form.getByLabel("Confirme sua senha")).toHaveValue("");
  await expect(form.getByRole("checkbox")).not.toBeChecked();
  expect(requests).toEqual([
    {
      path: "/me/close-account",
      body: {
        currentPassword: secret,
        confirmDeactivation: true,
        acknowledgeDataRetention: true,
      },
    },
  ]);
});

test("password stays available until the request finishes, then is cleared", async ({
  page,
}) => {
  await setup(page);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/backend/me/email-change/request", async (route) => {
    await pending;
    await route.fulfill({ status: 202, json: { status: "accepted" } });
  });
  await openAccountPanel(page, "Alterar e-mail");
  const form = formFor(page, "Solicitar alteração");
  await form.getByLabel("Novo e-mail").fill("new@example.test");
  await form.getByLabel("Senha atual").fill(secret);
  await form.getByRole("button").click();
  await expect(form.getByRole("button")).toBeDisabled();
  await expect(form.getByLabel("Senha atual")).toHaveValue(secret);
  release();
  await expect(form.getByLabel("Senha atual")).toHaveValue("");
});

test("successful deactivation ends access and removes the confirmation form", async ({
  page,
}) => {
  await setup(page);
  await openAccountPanel(page, "Desativar conta");
  const form = formFor(page, "Desativar acesso");
  await form.getByLabel("Confirme sua senha").fill(secret);
  await form.getByRole("checkbox").check();
  await form.getByRole("button").click();
  await page.getByRole("alertdialog", { name: "Desativar sua conta?" })
    .getByRole("button", { name: "Desativar acesso" }).click();
  await expect(page).toHaveURL(/\/entrar$/);
  await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Desativar acesso" }),
  ).toHaveCount(0);
});
