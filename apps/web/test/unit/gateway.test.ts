import { afterEach, describe, expect, it, vi } from "vitest";
import { permittedPath, publicPath, sameOrigin } from "../../src/lib/gateway";
afterEach(() => vi.unstubAllEnvs());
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
    ])
      expect(permittedPath(path), path).toBe(false);
  });
  it("allows clinical and operational routes while requiring backend authorization", () => {
    for (const path of [
      "/me",
      "/emotions",
      "/emotional-records",
      "/session-items/123/audio-url",
      "/psychologist/patients/123/analytics/summary",
      "/admin/users",
      "/admin/beta/end",
      "/auth/sessions",
      "/auth/password",
      "/auth/logout-all",
    ])
      expect(permittedPath(path), path).toBe(true);
  });
  it("only exposes registration and password recovery without a session", () => {
    expect(publicPath("/auth/register")).toBe(true);
    expect(publicPath("/auth/password-recovery/confirm")).toBe(true);
    for (const path of [
      "/me",
      "/admin/users",
      "/auth/email-verification/confirm",
      "/invitations/accept",
    ])
      expect(publicPath(path)).toBe(false);
  });
});
