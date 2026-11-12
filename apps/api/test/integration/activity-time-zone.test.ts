import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { ActivityTimeZoneMismatchError, assertActivityTimeZoneMatchesDatabase } from '../../src/infrastructure/database/activity-time-zone.js';
import { createTestDatabase } from './helpers/database.js';

let db: Awaited<ReturnType<typeof createTestDatabase>>;
beforeAll(async () => { db = await createTestDatabase(); });
afterAll(async () => { await db?.close(); });

describe('fallback de fuso verificado na inicialização / prontidão', () => {
  it('o fallback do banco é o default da aplicação', async () => {
    expect((await db.runtime.query('SELECT app.activity_fallback_time_zone() AS tz')).rows[0].tz).toBe(loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/x', LOG_LEVEL: 'silent' }).ACTIVITY_TIME_ZONE);
  });
  it('env igual ao banco: a verificação passa (papel de runtime)', async () => {
    const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/x', LOG_LEVEL: 'silent' });
    await expect(assertActivityTimeZoneMatchesDatabase(db.runtime, config.ACTIVITY_TIME_ZONE)).resolves.toBeUndefined();
  });
  it('env diferente (America/Manaus): falha com a mensagem esperada', async () => {
    const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/x', LOG_LEVEL: 'silent', ACTIVITY_TIME_ZONE: 'America/Manaus' });
    const attempt = assertActivityTimeZoneMatchesDatabase(db.runtime, config.ACTIVITY_TIME_ZONE);
    await expect(attempt).rejects.toBeInstanceOf(ActivityTimeZoneMismatchError);
    await expect(attempt).rejects.toThrow('ACTIVITY_TIME_ZONE (America/Manaus) difere do fallback do banco (America/Sao_Paulo). Ajuste a variável ou crie uma migration que altere app.activity_fallback_time_zone().');
  });
});
