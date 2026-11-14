import { test, expect } from "@playwright/test";
import { fixture } from "./fixtures/workspace";

const id = "0199ac11-1000-7000-8000-000000000001";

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
