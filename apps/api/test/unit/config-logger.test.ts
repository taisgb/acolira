import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config/env.js';
import { loggerOptions } from '../../src/infrastructure/logger.js';

describe('configuration and logging', () => {
  const base = { DATABASE_URL: 'postgresql://localhost/acolira_test' };
  it('requires verified database TLS and explicit HTTPS origins in deployed environments', () => {
    expect(() => loadConfig({ ...base, NODE_ENV: 'production' })).toThrow();
    expect(() => loadConfig({ ...base, NODE_ENV: 'staging', DATABASE_SSL: 'true', CORS_ORIGINS: '*' })).toThrow();
    expect(loadConfig({ ...base, NODE_ENV: 'production', DATABASE_SSL: 'true', CORS_ORIGINS: 'https://app.acolira.com.br' }).DATABASE_SSL).toBe(true);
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
