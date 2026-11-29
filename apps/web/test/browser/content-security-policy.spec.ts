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

test("documents outside /api never escape the policy, including look-alike paths", async ({ request }) => {
  for (const path of ["/apifoo", "/api-docs", "/favicon.ico.html", "/_next/imagem", "/rota-inexistente/x"]) {
    const response = await request.get(path);
    if ((response.headers()["content-type"] ?? "").includes("text/html")) {
      expect(response.headers()["content-security-policy"], path).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
    }
  }
});

test("hashed build assets are cacheable while documents and BFF responses are not", async ({ page, request }) => {
  const document = await request.get("/entrar");
  expect(document.headers()["cache-control"]).toContain("no-store");
  expect((await request.get("/api/session")).headers()["cache-control"]).toContain("no-store");
  const scripts: string[] = [];
  page.on("response", response => { if (response.url().includes("/_next/static/") && response.url().endsWith(".js")) scripts.push(response.url()); });
  await fixture(page, "PATIENT");
  await page.goto("/entrar");
  await expect.poll(() => scripts.length).toBeGreaterThan(0);
  const asset = await request.get(scripts[0]);
  // next dev (modo do CI) serve tudo com no-store, must-revalidate; no build de
  // produção os arquivos com hash precisam sair como immutable.
  const assetCache = asset.headers()["cache-control"];
  expect(assetCache).not.toBe("private, no-store");
  if (!assetCache.includes("must-revalidate")) expect(assetCache).toContain("immutable");
});

test("client-side navigation and the not-found document stay inside the policy", async ({ page, request }) => {
  const violations: string[] = [];
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", event => console.log(`CSP-VIOLATION ${event.effectiveDirective}`)));
  page.on("console", message => { if (message.text().startsWith("CSP-VIOLATION")) violations.push(message.text()); });
  await fixture(page, "PSYCHOLOGIST");
  await page.goto("/app");
  const link = page.locator('a[href^="/app/"]').filter({ visible: true }).first();
  await expect(link).toBeVisible();
  const target = await link.getAttribute("href");
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${target}$`));
  await page.waitForLoadState("networkidle");
  expect(violations).toEqual([]);
  const missing = await request.get("/_not-found");
  // 404 no build de produção; em next dev a rota catch-all responde 200.
  expect([200, 404]).toContain(missing.status());
  expect(missing.headers()["content-security-policy"]).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
});

test("prefetch headers cannot strip the policy from an HTML document", async ({ request }) => {
  const variants: Record<string, string>[] = [{ purpose: "prefetch" }, { "next-router-prefetch": "1" }, { "sec-purpose": "prefetch" }];
  for (const headers of variants) {
    const response = await request.get("/entrar", { headers });
    expect(response.headers()["content-type"], JSON.stringify(headers)).toContain("text/html");
    expect(response.headers()["content-security-policy"], JSON.stringify(headers)).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
  }
});
