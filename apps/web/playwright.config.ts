import { defineConfig, devices } from "@playwright/test";

// CI owns a fresh, loopback-only server. Publish its URL to the specs that
// require explicit isolation, without treating it as a pre-existing server.
const suppliedBaseURL = process.env.PLAYWRIGHT_BASE_URL;
const managedCI = Boolean(process.env.CI) && !suppliedBaseURL;
const managedBaseURL = managedCI ? "http://127.0.0.1:5173" : "http://localhost:5173";
if (managedCI) process.env.PLAYWRIGHT_BASE_URL = managedBaseURL;

export default defineConfig({
  testDir: "test/browser",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: "list",
  use: {
    baseURL: suppliedBaseURL || managedBaseURL,
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    channel: process.env.CI ? undefined : "chrome",
  },
  webServer: suppliedBaseURL
    ? undefined
    : {
        command: "node node_modules/next/dist/bin/next dev --port 5173" + (managedCI ? " --hostname 127.0.0.1" : ""),
        env: {
          NEXT_PUBLIC_SPACE_DOMAIN: "localhost",
          ...(managedCI ? { API_INTERNAL_URL: "http://127.0.0.1:1", WEB_ORIGIN: managedBaseURL } : {}),
        },
        url: managedBaseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120000,
      },
});
