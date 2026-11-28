import { execFileSync } from 'node:child_process';

// A declaration and database names alone cannot prove physical isolation.
// Require a running, labelled PostgreSQL 17 container with volatile storage,
// and compare its cluster identity with the connection before any mutation.
export async function assertDisposableContainer(admin, env = process.env, run = execFileSync) {
  const id = env.ACOLIRA_POSTGRES_CONTAINER;
  if (!/^[a-f0-9]{64}$/.test(id ?? '')) throw new Error('Dedicated ACOLIRA_POSTGRES_CONTAINER ID required');
  const url = new URL(env.TEST_DATABASE_ADMIN_URL);
  if (url.search || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('Direct loopback PostgreSQL URL required');
  const docker = args => run('docker', args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });
  let container, identity;
  try {
    [container] = JSON.parse(docker(['inspect', id]));
    const ports = container.NetworkSettings?.Ports?.['5432/tcp'] ?? [];
    const mounts = container.Mounts ?? [];
    // Docker represents --tmpfs in HostConfig.Tmpfs; --mount type=tmpfs
    // is represented in Mounts. Both are daemon-confirmed volatile mounts.
    const volatileData = mounts.some(m => m.Type === 'tmpfs' && m.Destination === '/var/lib/postgresql/data') ||
      Object.hasOwn(container.HostConfig?.Tmpfs ?? {}, '/var/lib/postgresql/data');
    if (container.Id !== id || !container.State?.Running ||
        container.Config?.Image !== 'postgres:17' ||
        container.Config?.Labels?.['acolira.disposable'] !== 'true' ||
        !volatileData || mounts.some(m => m.Type !== 'tmpfs') ||
        !ports.every(p => ['127.0.0.1', '::1'].includes(p.HostIp)) ||
        !ports.some(p => p.HostPort === (url.port || '5432'))) {
      throw new Error('unsafe container');
    }
    identity = docker(['exec', '--user', 'postgres', id, 'psql', '-X', '-U', 'postgres', '-d', 'postgres', '-Atc', 'SELECT system_identifier FROM pg_control_system()']).trim();
  } catch {
    throw new Error('Cannot verify disposable PostgreSQL container; refusing mutations');
  }
  if (!/^\d+$/.test(identity)) throw new Error('Invalid disposable cluster identity');
  const connected = await admin.query("SELECT system_identifier::text AS system_identifier, current_setting('data_directory') AS data_directory FROM pg_control_system()");
  if (connected.rows[0]?.system_identifier !== identity) throw new Error('PostgreSQL connection does not belong to disposable container');
  if (!/^\/var\/lib\/postgresql\/data(?:\/|$)/.test(connected.rows[0]?.data_directory ?? '')) throw new Error('PostgreSQL data directory is outside disposable tmpfs');
}
