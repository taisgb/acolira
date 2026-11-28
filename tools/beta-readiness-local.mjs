// Local mirror of the CI gates (.github/workflows/ci.yml). Restored from 76ba940
// without the clean:generated step (its script is no longer versioned).
// Integration tests require a dedicated, disposable PostgreSQL 17 cluster:
// TEST_DATABASE_ADMIN_URL=postgresql://postgres@localhost:5432/acolira_test
// ACOLIRA_DISPOSABLE_POSTGRES=1 (the suite refuses shared clusters).
import { spawnSync } from "node:child_process";

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const gates = [
  ["disposable cluster guard", ["node", "--test", "tools/disposable-postgres.test.mjs"]],
  ["Docker context canaries", ["node", "tools/docker-context-canary.mjs"]],
  ["lint", ["pnpm", "lint"]],
  ["mobile typecheck", ["pnpm", "mobile:typecheck"]],
  ["mobile contracts", ["pnpm", "mobile:contracts"]],
  ["mobile tool renderer", ["pnpm", "mobile:tools"]],
  ["mobile tests", ["pnpm", "mobile:test"]],
  ["typecheck", ["pnpm", "typecheck"]],
  ["unit tests", ["pnpm", "test"]],
  ["integration tests", ["pnpm", "test:integration"]],
  ["build", ["pnpm", "build"]],
  ["web e2e", ["pnpm", "test:web:e2e"]],
  ["OpenAPI generation", ["pnpm", "openapi"]],
  ["OpenAPI unchanged", ["git", "diff", "--exit-code", "--", "apps/api/openapi/openapi.json"]],
  ["dependency audit", ["pnpm", "audit", "--audit-level=low"]],
];

const results = [];
for (const [name, [tool, ...args]] of gates) {
  process.stdout.write(`\n=== ${name} ===\n`);
  const started = Date.now();
  const result = spawnSync(tool === "pnpm" ? command : tool, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32" && tool === "pnpm",
  });
  const status = result.status ?? 1;
  results.push({ name, status, ms: Date.now() - started });
  if (status !== 0) {
    process.stderr.write(`\nGate failed: ${name} (exit ${status}).\n`);
    process.stderr.write("Stopping so the first failure remains clear. Fix it and rerun the command.\n");
    process.exit(status);
  }
}

process.stdout.write("\n=== local Beta Readiness gates ===\n");
for (const item of results) {
  process.stdout.write(`PASS  ${item.name}  ${Math.round(item.ms / 1000)}s\n`);
}
process.stdout.write(
  "\nLocal gates passed. Gitleaks runs only in CI. This does not replace device or deployed-environment homologation.\n",
);
