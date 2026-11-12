import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent', CORS_ORIGINS: 'http://localhost:5173' });
const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
async function create(checkDatabase: () => Promise<void> = async () => {}) {
  const app = await buildApp(config, { checkDatabase }); apps.push(app); return app;
}
afterEach(async () => { await Promise.all(apps.splice(0).map(a => a.close())); });

describe('private by default HTTP boundary', () => {
  it('has explicit public liveness and no sensitive health detail', async () => {
    const app = await create();
    const response = await app.inject('/api/v1/health/live');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });
  it('returns generic readiness failure without leaking credentials', async () => {
    const app = await create(async () => { throw new Error('postgres://secret@db/private'); });
    const response = await app.inject('/api/v1/health/ready');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable' });
  });
  it.each(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const)('denies %s even with forged identity headers', async method => {
    const app = await create();
    app.route({ method, url: '/api/v1/test-private', handler: async () => ({ secret: true }) });
    const response = await app.inject({ method, url: '/api/v1/test-private', headers: { authorization: 'Bearer forged', 'x-user-id': 'admin', 'x-role': 'ADMIN' } });
    expect(response.statusCode).toBe(401);
    expect(response.json().code).toBe('AUTHENTICATION_REQUIRED');
  });
  it('rejects mass assignment with Zod strict input without reflecting input', async () => {
    const app = await create();
    app.post('/api/v1/validation-test', { config: { public: true }, schema: { body: z.strictObject({ intensity: z.number().int().min(1).max(5) }) } }, async () => ({ ok: true }));
    for (const payload of [{ intensity: 6 }, { intensity: 2, patient_id: 'sensitive' }]) {
      const response = await app.inject({ method: 'POST', url: '/api/v1/validation-test', payload });
      expect(response.statusCode).toBe(400);
      expect(response.json().code).toBe('VALIDATION_ERROR');
      expect(response.body).not.toContain('sensitive');
    }
  });
  it('hides internal error details and ignores client request IDs', async () => {
    const app = await create();
    app.get('/api/v1/error-test', { config: { public: true } }, async () => { throw new Error('private clinical text'); });
    const response = await app.inject({ url: '/api/v1/error-test', headers: { 'x-request-id': 'attacker-controlled' } });
    expect(response.statusCode).toBe(500);
    expect(response.body).not.toMatch(/private clinical|attacker-controlled|stack/);
  });
  it('allows only configured CORS origins', async () => {
    const app = await create();
    for (const origin of ['http://localhost:5173', 'https://untrusted.example']) {
      const response = await app.inject({ url: '/api/v1/health/live', headers: { origin } });
      expect(response.headers['access-control-allow-origin']).toBe(origin.includes('localhost') ? origin : undefined);
    }
  });
  it('enforces rate limits', async () => {
    const app = await create();
    let status = 0;
    for (let i = 0; i < 101; i++) status = (await app.inject('/api/v1/health/live')).statusCode;
    expect(status).toBe(429);
  });
  it('allows configured browser preflight without granting resource access', async () => {
    const app = await create();
    app.post('/api/v1/private-preflight', async () => ({ secret: true }));
    const response = await app.inject({ method: 'OPTIONS', url: '/api/v1/private-preflight', headers: { origin: 'http://localhost:5173', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } });
    expect(response.statusCode).toBe(204);
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect((await app.inject({ method: 'POST', url: '/api/v1/private-preflight' })).statusCode).toBe(401);
  });
  it('rate limits unauthenticated requests too', async () => {
    const app = await create();
    app.get('/api/v1/private-rate', async () => ({ secret: true }));
    let status = 0;
    for (let i = 0; i < 101; i++) status = (await app.inject('/api/v1/private-rate')).statusCode;
    expect(status).toBe(429);
  });
  it('exports OpenAPI with default bearer security and explicit health exceptions', async () => {
    const app = await create(); await app.ready();
    const spec = app.swagger();
    expect(spec.security).toEqual([{ bearerAuth: [] }]);
    expect(spec.paths?.['/api/v1/health/live']?.get?.security).toEqual([]);
    expect(spec.paths?.['/api/v1/auth/login']?.post?.security).toEqual([]);
    expect(spec.paths?.['/api/v1/auth/refresh']?.post?.security).toEqual([]);
    expect(spec.paths?.['/api/v1/me']?.get).toBeDefined();
    expect(spec.paths?.['/api/v1/me']?.get?.security).not.toEqual([]);
  });
});

it('preserves the complete published OpenAPI contract without a database', async () => {
  const app = await create();
  await app.ready();
  const published = JSON.parse(readFileSync(new URL('../../openapi/openapi.json', import.meta.url), 'utf8'));
  expect(JSON.parse(JSON.stringify(app.swagger()))).toEqual(published);
});
