import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

// Export only a synthetic scratch image. Never send the real working tree or
// credentials to Docker. The same root policy used by all release Dockerfiles
// must exclude every canary while retaining the files needed by migrations.
const root = mkdtempSync(join(tmpdir(), 'acolira-context-'));
const context = join(root, 'context'), output = join(root, 'output');
const forbidden = ['.env', '.env.production', 'apps/api/.env', '.aws/credentials', '.ssh/config', '.gnupg/private', 'nested/.npmrc', '.netrc', 'credentials.json', 'nested/client-credentials.json', 'private.pem', 'nested/id_ed25519', 'nested/key.p12', 'db.sqlite', 'clinical.dump', 'clinical.backup', 'clinical.bak-123', 'clinical.sql.gz', 'clinical.pgdump', 'secrets/token.txt', 'nested/secrets/api.txt', 'clinical.sql', 'nested/export.sql', 'infra/clinical.sql', 'apps/api/migrations/backup.sql', 'backups/data.json', '.local/patient.json', 'node_modules/private.txt', '.git/config'];
const allowed = ['package.json', '.npmrc', 'apps/api/migrations/0075_canary.up.sql', 'infra/bootstrap.sql'];
function put(path, value) {
  const target = join(context, path); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, value);
}
try {
  // The tracked root npmrc is intentionally retained for reproducible installs.
  // Its entire contents must remain public configuration, never registry auth.
  assert.deepEqual(readFileSync(new URL('../.npmrc', import.meta.url), 'utf8').trim().split(/\r?\n/).sort(), ['engine-strict=true', 'save-exact=true']);
  mkdirSync(context);
  put('.dockerignore', readFileSync(new URL('../.dockerignore', import.meta.url)));
  put('Dockerfile', 'FROM scratch\nCOPY . /\n');
  for (const path of [...forbidden, ...allowed]) put(path, `SYNTHETIC CANARY ${path}\n`);
  execFileSync('docker', ['build', '--no-cache', '--output', `type=local,dest=${output}`, context], { stdio: 'inherit', timeout: 120000 });
  for (const path of forbidden) assert.equal(existsSync(join(output, path)), false, `Sensitive canary entered image: ${path}`);
  for (const path of allowed) assert.equal(existsSync(join(output, path)), true, `Required file excluded: ${path}`);
  // No unexpected synthetic secret can hide under a different destination.
  const files = readdirSync(output, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
  assert.ok(files.length >= allowed.length);
  console.log(`PASS: ${forbidden.length} sensitive canaries excluded; ${allowed.length} required files retained in exported scratch image.`);
} finally {
  // Both paths are children of this process's freshly allocated temporary root.
  rmSync(root, { recursive: true, force: true });
}
