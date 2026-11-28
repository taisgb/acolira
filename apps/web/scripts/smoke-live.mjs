import { createRequire } from "node:module";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
  assertDisposableCluster,
  disposableTestUrl,
} from "./disposable-postgres.mjs";
import { buildApp } from "../../api/dist/src/app.js";
import { loadConfig } from "../../api/dist/src/config/env.js";
import { loadAuthConfig } from "../../api/dist/src/modules/auth/config.js";
import { AuthService } from "../../api/dist/src/modules/auth/service.js";
import { createCareServices } from "../../api/dist/src/modules/care/services.js";
import { CryptoService } from "../../api/dist/src/infrastructure/crypto/service.js";
import { LocalKeyProvider } from "../../api/dist/src/infrastructure/crypto/providers.js";
import { SessionItemService } from "../../api/dist/src/modules/session-items/service.js";
import { migrate } from "../../api/dist/src/infrastructure/database/migrate.js";
const require = createRequire(
  new URL("../../api/package.json", import.meta.url),
);
const webRequire = createRequire(new URL("../package.json", import.meta.url));
const { Pool } = require("pg"),
  { chromium } = webRequire("@playwright/test");
const adminUrl = disposableTestUrl(
  process.env.TEST_DATABASE_ADMIN_URL,
).toString();
const baseUrl = new URL(adminUrl);
const roleUrl = (role) => {
  const url = new URL(baseUrl);
  url.username = role;
  url.password = password;
  url.pathname = "/" + database;
  return url.toString();
};
const webOrigin = process.env.WEB_SMOKE_ORIGIN || "http://localhost:5173";
const admin = new Pool({ connectionString: adminUrl, connectionTimeoutMillis: 5000, query_timeout: 15000 });
const database = "acolira_test_web_" + randomBytes(6).toString("hex"),
  password = randomBytes(24).toString("hex");
let dbCreated = false,
  migrator,
  runtime,
  app,
  browser,
  cleaning;
let interrupted = false;
function checkInterrupted() {
  if (interrupted) throw new Error('Smoke interrupted');
}
// Each step runs even if a previous one fails, so the temporary database is
// dropped and the original test error is never masked by a cleanup error.
function cleanup() {
  cleaning ??= (async () => {
    const steps = [
      () => browser?.close(),
      () => app?.close(),
      () => runtime?.end(),
      () => migrator?.end(),
      async () => {
        if (!dbCreated) return;
        assert(/^acolira_test_web_[a-f0-9]{12}$/.test(database));
        await admin.query(`DROP DATABASE "${database}" WITH (FORCE)`);
      },
      () => admin.end(),
    ];
    for (const step of steps)
      try {
        await step();
      } catch (error) {
        process.exitCode = 1;
        console.error(`Smoke cleanup step failed: ${error?.message ?? error}`);
      }
  })();
  return cleaning;
}
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    interrupted = true;
    process.exitCode = 130;
    // Let in-flight setup settle before finally inspects dbCreated/pools.
    // Closing the browser interrupts pending page waits without racing DDL cleanup.
    void browser?.close().catch(() => {});
  });
try {
  const version = Number(
    (await admin.query("SHOW server_version_num")).rows[0].server_version_num,
  );
  assert(version >= 170000 && version < 180000);
  // OP-01: roles are cluster-wide. Prove the cluster is disposable first.
  await assertDisposableCluster(admin);
  checkInterrupted();
  await admin.query(`CREATE DATABASE "${database}"`);
  dbCreated = true;
  checkInterrupted();
  for (const role of ["acolira_migrator", "acolira_app"]) {
    checkInterrupted();
    await admin.query(
      `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='${role}') THEN CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE; END IF; END $$`,
    );
    await admin.query(`ALTER ROLE ${role} PASSWORD '${password}'`);
  }
  await admin.query(`REVOKE ALL ON DATABASE "${database}" FROM PUBLIC`);
  await admin.query(
    `GRANT CONNECT,CREATE ON DATABASE "${database}" TO acolira_migrator`,
  );
  await admin.query(`GRANT CONNECT ON DATABASE "${database}" TO acolira_app`);
  migrator = new Pool({ connectionString: roleUrl("acolira_migrator") });
  runtime = new Pool({ connectionString: roleUrl("acolira_app") });
  await migrate(
    migrator,
    fileURLToPath(new URL("../../api/migrations", import.meta.url)),
    "up",
  );
  checkInterrupted();
  const role = (
    await runtime.query(
      "SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=current_user",
    )
  ).rows[0];
  assert(!role.rolsuper && !role.rolbypassrls);
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: roleUrl("acolira_app"),
    LOG_LEVEL: "silent",
  });
  const auth = await AuthService.create(
    runtime,
    loadAuthConfig({ JWT_SECRET_BASE64: randomBytes(32).toString("base64") }),
  );
  const crypto = new CryptoService(
    new LocalKeyProvider(new Map([["web-test", randomBytes(32)]]), "web-test"),
  );
  const care = createCareServices(runtime, config, crypto, {
    send: async () => {},
  });
  const items = new SessionItemService(runtime, crypto, null);
  app = await buildApp(config, {
    auth,
    care,
    sessionItems: items,
    checkDatabase: async () => {
      await runtime.query("SELECT 1");
    },
  });
  await app.listen({ port: 3000, host: "127.0.0.1" });
  checkInterrupted();
  const email = "web-smoke@example.test",
    loginPassword = randomBytes(20).toString("hex");
  await auth.register({
    email,
    password: loginPassword,
    displayName: "Pessoa de teste real",
    role: "PATIENT",
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  checkInterrupted();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(webOrigin + "/entrar");
  await page.getByRole("heading", { name: "Que bom ter você aqui." }).waitFor();
  await page.getByLabel("E-mail", { exact: true }).fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(loginPassword);
  await page.getByRole("button", { name: "Entrar no meu espaço" }).click();
  await page.getByRole("heading", { name: "Olá, Pessoa." }).waitFor();
  const cookies = await context.cookies();
  assert(
    cookies.some(
      (c) =>
        c.name === "acolira-refresh" && c.httpOnly && c.sameSite === "Strict",
    ),
  );
  assert(!(await page.evaluate(() => document.cookie)).includes("acolira-"));
  const csrf = await context.request.post(
    webOrigin + "/api/backend/session-items",
    {
      data: { content: "denied" },
      headers: { origin: "https://attacker.example" },
    },
  );
  assert.equal(csrf.status(), 403);
  await page.getByRole("button", { name: "Alegria", exact: false }).click();
  await page.getByRole("button", { name: "Intensidade 3 de 5" }).click();
  await page
    .getByLabel("Quer contar um pouco mais?")
    .fill("Registro sintético do teste integrado.");
  await page.getByRole("button", { name: "Salvar registro" }).click();
  await page
    .getByText("Registro salvo. Cada momento ajuda a contar a sua história.")
    .waitFor();
  await page.getByRole("link", { name: "Próxima sessão", exact: true }).click();
  await page
    .getByLabel("O que você quer levar para a próxima sessão?")
    .fill("Assunto sintético do teste integrado.");
  await page.getByRole("button", { name: "Salvar assunto" }).click();
  await page
    .getByText("Assunto sintético do teste integrado.", { exact: true })
    .waitFor();
  const unauthorized = await context.request.get(
    webOrigin + "/api/backend/psychologist/patients",
  );
  assert.equal(unauthorized.status(), 403);
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await page.getByRole("heading", { name: "Que bom ter você aqui." }).waitFor();
  assert(!(await context.cookies()).some((c) => c.name.startsWith("acolira-")));
  console.log(
    "PASS: browser -> Next BFF -> Fastify -> PostgreSQL 17; login, HttpOnly cookies, CSRF denial, record, shared note, professional endpoint denial, logout.",
  );
} finally {
  await cleanup();
}
