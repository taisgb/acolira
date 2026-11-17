import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// POSIX signals differ from Windows forced termination. These real Docker
// lifecycle checks run on the same Linux platform as CI/release operations.
const options = { skip: process.platform !== 'linux', timeout: 60000 };
const runner = fileURLToPath(new URL('./test-isolated-postgres.mjs', import.meta.url));
async function execute(env, interrupt) {
  const child = spawn(process.execPath, [runner], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '', id;
  child.stdout.on('data', chunk => {
    output += chunk;
    const match = output.match(/Disposable PostgreSQL container: ([a-f0-9]{64})/);
    if (match && !id) { id = match[1]; if (interrupt) child.kill('SIGTERM'); }
  });
  child.stderr.resume();
  const timer = setTimeout(() => child.kill('SIGKILL'), 45000);
  try {
    const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    assert.ok(id, 'runner must create and identify its own container');
    assert.equal(code, interrupt ? 130 : 1, 'runner must handle interruption/setup failure and exit explicitly');
    const remaining = execFileSync('docker', ['ps', '-aq', '--no-trunc', '--filter', `id=${id}`], { encoding: 'utf8', timeout: 10000 }).trim();
    assert.equal(remaining, '', 'temporary container must be removed');
  } finally {
    clearTimeout(timer);
    if (id) {
      // Only the exact random ID emitted by this test's own runner is targeted.
      try { execFileSync('docker', ['rm', '-f', '-v', id], { stdio: 'ignore', timeout: 10000 }); } catch { /* already removed */ }
    }
  }
}
test('removes the real disposable container when setup fails', options, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'acolira-docker-failure-'));
  const realDocker = execFileSync('which', ['docker'], { encoding: 'utf8' }).trim();
  try {
    // Intercept only start; create and cleanup still use the actual Docker API.
    writeFileSync(join(folder, 'docker'), `#!/bin/sh\nif [ "$1" = start ]; then exit 71; fi\nexec '${realDocker.replaceAll("'", "'\\''")}' "$@"\n`, { mode: 0o700 });
    await execute({ ...process.env, PATH: `${folder}:${process.env.PATH}` }, false);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
test('removes the real disposable container after SIGTERM during setup', options, async () => {
  await execute(process.env, true);
});
