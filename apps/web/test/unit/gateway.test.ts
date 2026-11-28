import { afterEach, describe, expect, it, vi } from "vitest";
import { permittedPath, publicPath, sameOrigin, upstream } from "../../src/lib/gateway";
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
describe("browser gateway boundaries", () => {
  it("rejects missing and hostile origins even when the destination host is manipulated", () => {
    vi.stubEnv("WEB_ORIGIN", "https://acolira.example");
    expect(
      sameOrigin(
        new Request("https://hostile.example", {
          headers: { origin: "https://hostile.example" },
        }),
      ),
    ).toBe(false);
    expect(sameOrigin(new Request("https://acolira.example"))).toBe(false);
    expect(
      sameOrigin(
        new Request("https://acolira.example", {
          headers: { origin: "https://acolira.example" },
        }),
      ),
    ).toBe(true);
  });
  it("accepts writes from a valid professional subdomain even when an internal proxy normalizes the request host", () => {
    vi.stubEnv("WEB_ORIGIN", "https://acolira.com.br");
    vi.stubEnv("NEXT_PUBLIC_SPACE_DOMAIN", "acolira.com.br");
    vi.stubEnv("NODE_ENV", "production");
    expect(sameOrigin(new Request("https://marina.acolira.com.br/api/session", { headers: { origin: "https://marina.acolira.com.br", "sec-fetch-site": "same-origin" } }))).toBe(true);
    expect(sameOrigin(new Request("https://acolira.com.br/api/session", { headers: { origin: "https://marina.acolira.com.br", "sec-fetch-site": "same-site" } }))).toBe(true);
    expect(sameOrigin(new Request("https://acolira.com.br/api/session", { headers: { origin: "http://marina.acolira.com.br", "sec-fetch-site": "same-site" } }))).toBe(false);
    expect(sameOrigin(new Request("https://acolira.com.br/api/session", { headers: { origin: "https://marina.acolira.com.br:444", "sec-fetch-site": "same-site" } }))).toBe(false);
    expect(sameOrigin(new Request("https://a.b.acolira.com.br/api/session", { headers: { origin: "https://a.b.acolira.com.br", "sec-fetch-site": "same-origin" } }))).toBe(false);
    expect(sameOrigin(new Request("https://marina.example.com/api/session", { headers: { origin: "https://marina.example.com", "sec-fetch-site": "same-origin" } }))).toBe(false);
  });
  it("accepts a localhost professional subdomain when Next normalizes request.url and Host to the root host", () => {
    vi.stubEnv("WEB_ORIGIN", "http://localhost:5173");
    vi.stubEnv("NEXT_PUBLIC_SPACE_DOMAIN", "localhost");
    vi.stubEnv("NODE_ENV", "development");
    expect(
      sameOrigin(
        new Request("http://localhost:5173/api/session", {
          headers: {
            origin: "http://taisgb.localhost:5173",
            host: "localhost:5173",
            "sec-fetch-site": "same-site",
          },
        }),
      ),
    ).toBe(true);
    expect(
      sameOrigin(
        new Request("http://localhost:5173/api/session", {
          headers: {
            origin: "http://taisgb.localhost:3001",
            host: "localhost:5173",
            "sec-fetch-site": "same-site",
          },
        }),
      ),
    ).toBe(false);
    expect(
      sameOrigin(
        new Request("http://localhost:5173/api/session", {
          headers: {
            origin: "http://a.b.localhost:5173",
            host: "localhost:5173",
            "sec-fetch-site": "same-site",
          },
        }),
      ),
    ).toBe(false);
  });
  it("fails closed in production without a configured origin", () => {
    vi.stubEnv("WEB_ORIGIN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(
      sameOrigin(
        new Request("https://acolira.example", {
          headers: { origin: "https://acolira.example" },
        }),
      ),
    ).toBe(false);
  });
  it("does not expose login tokens, refresh, webhooks, arbitrary URLs or traversal through the general proxy", () => {
    for (const path of [
      "/auth/login",
      "/auth/refresh",
      "/admin/auth/login",
      "/billing/webhooks/mercadopago",
      "https://example.com",
      "//example.com",
      "/me/../auth/login",
      "/me/%2e%2e/auth/login",
      "/me\\auth",
      "/me?x=1",
      "/care-goals/other/route",
      "/care-goals/0199ac11-1000-7000-8000-000000000099/private",
      "/care-goals/invalid-id/observations",
    ])
      expect(permittedPath(path), path).toBe(false);
  });
  it("rejects control characters that URL parsing would strip before normalizing dot segments (H-01)", () => {
    for (const path of [
      "/me/.\t./psychologist/home-focus",
      "/me/.\n./admin/users",
      "/me/.\r./billing/webhooks/mercadopago",
      "/me/..\t/admin/users",
      "/me/\t../admin/users",
      "/me/.\u0000./admin/users",
      "/me/. ./admin/users",
      "/emotions\t",
      "/me/a\u0085b",
    ])
      expect(permittedPath(path), JSON.stringify(path)).toBe(false);
    expect(permittedPath("/me")).toBe(true);
    expect(permittedPath("/me/professional-space/logo")).toBe(true);
  });
  it("allows clinical and operational routes while requiring backend authorization", () => {
    for (const path of [
      "/me",
      "/emotions",
      "/emotional-records",
      "/session-items/123/audio-url",
      "/care-goals",
      "/care-goals/0199ac11-1000-7000-8000-000000000099",
      "/care-goals/0199ac11-1000-7000-8000-000000000099/observations",
      "/psychologist/patients/0199ac11-1000-7000-8000-000000000099/goals",
      "/psychologist/patients/123/analytics/summary",
      "/admin/users",
      "/admin/beta/end",
      "/feedback",
      "/admin/feedback",
      "/admin/feedback/0199ac11-1000-7000-8000-000000000099",
      "/auth/sessions",
      "/auth/password",
      "/auth/logout-all",
    ])
      expect(permittedPath(path), path).toBe(true);
  });
  it("only exposes explicit onboarding/recovery routes and bounded professional branding without a session", () => {
    expect(publicPath("/auth/register")).toBe(true);
    expect(publicPath("/auth/password-recovery/confirm")).toBe(true);
    expect(permittedPath("/public/professional-spaces/marina")).toBe(true);
    expect(permittedPath("/patient/professional-spaces/marina")).toBe(true);
    expect(permittedPath("/patient/professional-spaces/a/b")).toBe(false);
    expect(publicPath("/public/professional-spaces/marina")).toBe(true);
    expect(publicPath("/public/professional-spaces/marina/logo")).toBe(true);
    expect(publicPath("/public/professional-spaces/a/b")).toBe(false);
    for (const path of [
      "/me",
      "/admin/users",
      "/feedback",
      "/admin/feedback",
      "/auth/email-verification/confirm",
      "/invitations/accept",
      "/care-goals",
    ])
      expect(publicPath(path)).toBe(false);
  });

  it("fails closed in deployed environments without a strong BFF origin secret", async () => {
    vi.stubEnv("API_INTERNAL_URL", "http://api.internal:3000");
    vi.stubEnv("APP_ENV", "staging");
    for (const secret of ["", "short"]) {
      vi.stubEnv("BFF_ORIGIN_SECRET", secret);
      await expect(upstream("/health/live")).rejects.toThrow("BFF_ORIGIN_SECRET_NOT_CONFIGURED");
    }
    vi.stubEnv("BFF_ORIGIN_SECRET", "x".repeat(32));
    const fetchMock = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchMock);
    await upstream("/health/live");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("keeps local development working without APP_ENV or a secret", async () => {
    vi.stubEnv("API_INTERNAL_URL", "http://127.0.0.1:3000");
    vi.stubEnv("APP_ENV", "");
    vi.stubEnv("BFF_ORIGIN_SECRET", "");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    await expect(upstream("/health/live")).resolves.toBeInstanceOf(Response);
  });
});
