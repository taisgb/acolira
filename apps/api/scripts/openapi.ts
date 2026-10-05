import { mkdir, writeFile } from 'node:fs/promises';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
const app = await buildApp(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/offline', LOG_LEVEL: 'silent' }), { checkDatabase: async () => {} });
try {
  await app.ready();
  await mkdir('openapi', { recursive: true });
  await writeFile('openapi/openapi.json', JSON.stringify(app.swagger(), null, 2) + '\n');
} finally { await app.close(); }
