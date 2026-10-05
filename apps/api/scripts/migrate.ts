import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createPool } from '../src/infrastructure/database/pool.js';
import { migrate } from '../src/infrastructure/database/migrate.js';

async function main() {
  const direction = process.argv[2];
  if (direction !== 'up' && direction !== 'down') throw new Error('Invalid migration direction');
  if (direction === 'down' && ['production', 'staging'].includes(process.env.NODE_ENV ?? '')) throw new Error('Use a reviewed forward migration in deployed environments');
  if (!process.env.MIGRATION_DATABASE_URL) throw new Error('Migration URL required');
  const config = loadConfig({ ...process.env, DATABASE_URL: process.env.MIGRATION_DATABASE_URL });
  const pool = createPool(config);
  try { await migrate(pool, fileURLToPath(new URL('../../migrations', import.meta.url)), direction); }
  finally { await pool.end(); }
}
void main().catch(() => { process.stderr.write('Migration failed; check provisioning and migration history\n'); process.exitCode = 1; });
