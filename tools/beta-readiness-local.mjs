import { spawnSync } from "node:child_process";

const command = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const gates = [
  ["clean generated artifacts", ["clean:generated"]],
  ["lint", ["lint"]],
  ["mobile typecheck", ["mobile:typecheck"]],
  ["mobile contracts", ["mobile:contracts"]],
  ["mobile tool renderer", ["mobile:tools"]],
  ["typecheck", ["typecheck"]],
  ["unit tests", ["test"]],
  ["integration tests", ["test:integration"]],
  ["build", ["build"]],
  ["web e2e", ["test:web:e2e"]],
  ["OpenAPI generation", ["openapi"]],
  ["dependency audit", ["audit", "--audit-level=low"]],
];

const results = [];
for (const [name, args] of gates) {
  process.stdout.write(`\n=== ${name} ===\n`);
  const started = Date.now();
  const result = spawnSync(command, args, {
    cwd: process.cwd(),
    stdio: "inherit",
    env: process.env,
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
process.stdout.write("\nLocal gates passed. This does not replace device or deployed-environment homologation.\n");
