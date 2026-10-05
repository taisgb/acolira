import { defineConfig } from 'vitest/config';
// Integration setup/teardown applies and reverses 26 migrations on real PostgreSQL.
// Allow cold-disk DDL without relaxing the deadline of individual API tests.
export default defineConfig({ test: { environment: 'node', testTimeout: 15000, hookTimeout: 60000 } });
