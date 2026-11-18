import { execFileSync, spawn } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';

// Own the entire disposable cluster, including cleanup on setup/test failure or
// SIGINT/SIGTERM. No persistent volumes and no existing database URL is used.
const docker = args => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
let id, child, interrupted = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => {
  interrupted = true;
  child?.kill(signal);
});
try {
  if (process.argv.slice(2).some(arg => arg !== '--readiness')) throw new Error('Unsupported argument');
  id = docker(['create', '--label', 'acolira.disposable=true', '--tmpfs', '/var/lib/postgresql/data', '-p', '127.0.0.1::5432', '-e', 'POSTGRES_DB=acolira_test', '-e', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:17']);
  console.log(`Disposable PostgreSQL container: ${id}`);
  docker(['start', id]);
  let ready = false;
  for (let attempt = 0; attempt < 60 && !interrupted; attempt++) {
    try { docker(['exec', id, 'pg_isready', '-U', 'postgres', '-d', 'acolira_test']); ready = true; break; } catch { await setTimeout(500); }
  }
  if (!ready || interrupted) throw new Error('Disposable PostgreSQL startup failed or interrupted');
  const [container] = JSON.parse(docker(['inspect', id]));
  const port = container.NetworkSettings.Ports['5432/tcp'][0].HostPort;
  const env = { ...process.env, TEST_DATABASE_ADMIN_URL: `postgresql://postgres@127.0.0.1:${port}/acolira_test`, ACOLIRA_DISPOSABLE_POSTGRES: '1', ACOLIRA_POSTGRES_CONTAINER: id };
  const gate = process.argv.includes('--readiness') ? 'verify:beta:local' : 'test:integration';
  child = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', [gate], { env, stdio: 'inherit', shell: process.platform === 'win32' });
  const code = await new Promise((resolve, reject) => { child.once('error', reject); child.once('exit', (code) => resolve(code ?? 1)); });
  process.exitCode = interrupted ? 130 : code;
} catch (error) {
  // Avoid dumping Docker command environments or inherited connection secrets.
  console.error(`Isolated integration failed: ${error instanceof Error && error.message.startsWith('Disposable') ? error.message : 'check Docker availability and PostgreSQL 17 client tools'}`);
  process.exitCode = interrupted ? 130 : 1;
} finally {
  if (id) {
    try { docker(['rm', '-f', '-v', id]); } catch { console.error(`Failed to remove disposable test container ${id}`); process.exitCode = 1; }
  }
}
