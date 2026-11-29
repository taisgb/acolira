import { expect, test } from "@playwright/test";
import { fixture } from "./fixtures/workspace";

// A CSP é aplicada (não Report-Only) com nonce por requisição. Qualquer script
// inline sem nonce seria bloqueado e quebraria a hidratação; este teste falha
// se uma tela essencial disparar violação ou perder interatividade.
const screens = [["PATIENT", "/app"], ["PATIENT", "/app/conta"], ["PSYCHOLOGIST", "/app"], ["PSYCHOLOGIST", "/app/conta"], ["ADMIN", "/app"], ["PATIENT", "/entrar"]] as const;

for (const [role, path] of screens) {
  test(`${role} ${path}: enforced CSP with per-request nonce and no violations`, async ({ page }) => {
    const violations: string[] = [];
    await page.addInitScript(() => document.addEventListener("securitypolicyviolation", event => console.log(`CSP-VIOLATION ${event.effectiveDirective} ${event.blockedURI || "inline"}`)));
    page.on("console", message => { if (message.text().startsWith("CSP-VIOLATION")) violations.push(message.text()); });
    await fixture(page, role);
    const response = await page.goto(path);
    const policy = response!.headers()["content-security-policy"];
    expect(response!.headers()["content-security-policy-report-only"]).toBeUndefined();
    expect(policy).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
    expect(policy).not.toContain("'unsafe-inline' 'strict-dynamic'");
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main, [role=main], form").first()).toBeVisible();
    expect(violations).toEqual([]);
  });
}

test("each response carries a fresh nonce", async ({ page }) => {
  await fixture(page, "PATIENT");
  const first = (await page.goto("/entrar"))!.headers()["content-security-policy"];
  const second = (await page.goto("/entrar"))!.headers()["content-security-policy"];
  const nonce = (policy: string) => /'nonce-([^']+)'/.exec(policy)?.[1];
  expect(nonce(first)).toBeTruthy();
  expect(nonce(first)).not.toBe(nonce(second));
});
