import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { loggerOptions } from '../../src/infrastructure/logger.js';

describe('configuration and logging', () => {
  const base = { DATABASE_URL: 'postgresql://localhost/acolira_test' };
  const secret = 'test-only-origin-secret-'.repeat(2);
  const deployed = { ...base, NODE_ENV: 'production', APP_ENV: 'staging', DATABASE_SSL: 'true', CORS_ORIGINS: 'https://app.acolira.com.br', BFF_ORIGIN_SECRET: secret };
  it('requires verified database TLS and explicit HTTPS origins in deployed environments', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production', APP_ENV: 'production', BFF_ORIGIN_SECRET: secret })).toThrow();
    expect(() => loadConfig({ ...deployed, CORS_ORIGINS: '*' })).toThrow();
    expect(loadConfig({ ...deployed, APP_ENV: 'production' }).DATABASE_SSL).toBe(true);
  });
  it('separates runtime mode (NODE_ENV=production) from environment identity (APP_ENV)', () => {
    expect(loadConfig(deployed).APP_ENV).toBe('staging');
    expect(() => loadConfig({ ...deployed, APP_ENV: undefined })).toThrow('Invalid configuration fields: APP_ENV');
    expect(() => loadConfig({ ...deployed, APP_ENV: 'development' })).toThrow('APP_ENV');
    expect(() => loadConfig({ ...deployed, NODE_ENV: 'staging' })).toThrow('NODE_ENV');
    expect(() => loadConfig({ ...base, APP_ENV: 'production' })).toThrow('APP_ENV');
    expect(loadConfig(base).APP_ENV).toBe('development');
  });
  it('fails closed without a strong BFF origin secret in deployed environments', () => {
    expect(() => loadConfig({ ...deployed, BFF_ORIGIN_SECRET: '' })).toThrow('BFF_ORIGIN_SECRET');
    expect(() => loadConfig({ ...deployed, BFF_ORIGIN_SECRET: undefined })).toThrow('BFF_ORIGIN_SECRET');
    expect(() => loadConfig({ ...deployed, BFF_ORIGIN_SECRET: 'short' })).toThrow('BFF_ORIGIN_SECRET');
    expect(loadConfig(base).BFF_ORIGIN_SECRET).toBe('');
  });
  it('accepts only specific proxy addresses for trustProxy', () => {
    expect(loadConfig({ ...base, TRUSTED_PROXY_CIDRS: '10.0.0.0/8, 172.16.0.5,fd00::/8' }).TRUSTED_PROXY_CIDRS).toEqual(['10.0.0.0/8', '172.16.0.5', 'fd00::/8']);
    expect(loadConfig(base).TRUSTED_PROXY_CIDRS).toEqual([]);
    for (const bad of ['true', '0.0.0.0/0', '::/0', '10.0.0.0/33', 'ingress.local', '10.0.0.1/8/8', '10.0.0.0/x']) {
      expect(() => loadConfig({ ...base, TRUSTED_PROXY_CIDRS: bad }), bad).toThrow('TRUSTED_PROXY_CIDRS');
    }
  });
  it('rejects URL SSL overrides and does not echo invalid environment values', () => {
    expect(() => loadConfig({ DATABASE_URL: 'postgresql://secret@db/x?sslmode=no-verify' })).toThrow('Invalid configuration fields: DATABASE_URL');
    expect(() => loadConfig({ DATABASE_URL: 'super-secret-value' })).not.toThrow('super-secret-value');
  });
  it('redacts sensitive fields and excludes raw request/error content', () => {
    let output = '';
    const logger = pino(loggerOptions(loadConfig(base)), new Writable({ write(chunk, _encoding, callback) { output += chunk.toString(); callback(); } }));
    logger.info({ req: { url: '/?token=private-token', body: { content: 'clinical' }, headers: { authorization: 'jwt-secret' } }, password: 'password-secret', content: 'note-secret', err: new Error('database-secret') }, 'safe event');
    expect(output).toContain('safe event');
    expect(output).not.toMatch(/private-token|clinical|jwt-secret|password-secret|note-secret|database-secret/);
    logger.info({accessToken:'access-secret',refreshToken:'refresh-secret',currentPassword:'old-password',newPassword:'new-password',password_hash:'argon-hash',JWT_SECRET_BASE64:'signing-secret'},'auth event');
    expect(output).not.toMatch(/access-secret|refresh-secret|old-password|new-password|argon-hash|signing-secret/);
  });
});
