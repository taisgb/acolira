import { afterEach, expect, it, vi } from "vitest";
import { GET as android } from "../../src/app/.well-known/assetlinks.json/route";
import { GET as apple } from "../../src/app/.well-known/apple-app-site-association/route";
afterEach(() => vi.unstubAllEnvs());
it.each(["", "invalid"])("does not publish unconfigured associations: %s", async value => {
  vi.stubEnv("ANDROID_APP_SHA256_CERT_FINGERPRINT", value);
  vi.stubEnv("APPLE_TEAM_ID", value);
  for (const endpoint of [android, apple]) {
    const response = await endpoint();
    expect(response.status).toBe(503);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  }
});
it("publishes only the configured Android certificate", async () => {
  const fingerprint = Array(32).fill("AB").join(":");
  vi.stubEnv("ANDROID_APP_SHA256_CERT_FINGERPRINT", fingerprint.toLowerCase());
  const response = await android();
  expect(response.status).toBe(200);
  expect((await response.json())[0].target).toEqual({namespace:"android_app", package_name:"br.com.acolira.app", sha256_cert_fingerprints:[fingerprint]});
});
it("limits Apple association to invitation and email-change confirmation links", async () => {
  vi.stubEnv("APPLE_TEAM_ID", "A1B2C3D4E5");
  const response = await apple();
  expect(response.status).toBe(200);
  expect((await response.json()).applinks.details).toEqual([{appID:"A1B2C3D4E5.br.com.acolira.app", paths:["/accept-invitation","/confirm-email-change"]}]);
});
