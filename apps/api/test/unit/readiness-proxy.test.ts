import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(apps.splice(0).map(app => app.close()));
});

const base = { NODE_ENV: 'test', DATABASE_URL: 'postgresql://localhost/acolira_test', LOG_LEVEL: 'silent' };
async function create(env: Record<string, string>, checkDatabase: () => Promise<void>) {
  const app = await buildApp(loadConfig({ ...base, ...env }), { checkDatabase });
  apps.push(app);
  return app;
}

describe('readiness endpoint', () => {
  it('shares one in-flight database check between concurrent requests', async () => {
    let calls = 0;
    let release: () => void = () => {};
    const app = await create({}, () => { calls++; return new Promise<void>(resolve => { release = resolve; }); });
    const pending = Promise.all([1, 2, 3].map(() => app.inject('/api/v1/health/ready')));
    await new Promise(resolve => setImmediate(resolve));
    release();
    const responses = await pending;
    expect(calls).toBe(1);
    expect(responses.map(r => r.statusCode)).toEqual([200, 200, 200]);
  });

  it('reuses the result within READINESS_CACHE_MS and never when it is 0', async () => {
    let calls = 0;
    const cached = await create({ READINESS_CACHE_MS: '10000' }, async () => { calls++; });
    await cached.inject('/api/v1/health/ready');
    await cached.inject('/api/v1/health/ready');
    expect(calls).toBe(1);
    let direct = 0;
    const uncached = await create({ READINESS_CACHE_MS: '0' }, async () => { direct++; });
    await uncached.inject('/api/v1/health/ready');
    await uncached.inject('/api/v1/health/ready');
    expect(direct).toBe(2);
  });

  it('defaults the cache to 5s only in production', () => {
    expect(loadConfig(base).READINESS_CACHE_MS).toBe(0);
    const deployed = { ...base, NODE_ENV: 'production', APP_ENV: 'staging', DATABASE_SSL: 'true', CORS_ORIGINS: 'https://app.acolira.com.br', BFF_ORIGIN_SECRET: 'x'.repeat(32) };
    expect(loadConfig(deployed).READINESS_CACHE_MS).toBe(5000);
  });

  it('answers 503 without detail when the check hangs', async () => {
    vi.useFakeTimers();
    const app = await create({}, () => new Promise<void>(() => {}));
    const pending = app.inject('/api/v1/health/ready');
    await vi.advanceTimersByTimeAsync(3100);
    const response = await pending;
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ status: 'unavailable' });
  });

  it('applies its own rate limit', async () => {
    const app = await create({}, async () => {});
    let last = 200;
    for (let i = 0; i < 31; i++) last = (await app.inject('/api/v1/health/ready')).statusCode;
    expect(last).toBe(429);
  });
});

describe('trusted proxy handling', () => {
  async function ipBehind(env: Record<string, string>, remoteAddress: string) {
    const app = await create(env, async () => {});
    app.get('/api/v1/test-ip', { config: { public: true } }, async request => ({ ip: request.ip }));
    const response = await app.inject({ url: '/api/v1/test-ip', remoteAddress, headers: { 'x-forwarded-for': '203.0.113.7' } });
    return response.json().ip as string;
  }
  it('ignores X-Forwarded-For unless the peer is a configured proxy', async () => {
    expect(await ipBehind({}, '10.0.0.5')).toBe('10.0.0.5');
    expect(await ipBehind({ TRUSTED_PROXY_CIDRS: '10.0.0.0/8' }, '10.0.0.5')).toBe('203.0.113.7');
    expect(await ipBehind({ TRUSTED_PROXY_CIDRS: '10.0.0.0/8' }, '198.51.100.9')).toBe('198.51.100.9');
  });
});
