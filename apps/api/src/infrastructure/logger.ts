import type { LoggerOptions } from 'pino';
import type { Config } from '../config/env.js';

export function loggerOptions(config: Config): LoggerOptions {
  return {
    level: config.LOG_LEVEL,
    redact: {
      paths: ['artifactContent','*.artifactContent','comment','*.comment','answers','answer','value','emotion','emotionId','intensity','customInstruction','configuration','sourceContext','*.answers','*.answer','*.value','*.emotion','*.emotionId','*.intensity','*.customInstruction','*.configuration','*.sourceContext','req.headers', 'req.body', 'res.headers', 'password', 'currentPassword', 'newPassword', 'passwordHash', 'password_hash', 'token', 'accessToken', 'refreshToken', 'token_hash', 'authorization', 'context', 'content', 'secret', 'code', 'totp', 'secret_encrypted', 'otpauthUri', '*.code', '*.secret_encrypted', 'JWT_SECRET_BASE64', 'databaseUrl', '*.password', '*.token', '*.content', '*.context'],
      censor: '[REDACTED]',
    },
    // Allowlist serializers: raw URLs, query strings, bodies and error messages are omitted.
    serializers: {
      req: () => ({}),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      err: () => ({ type: 'InternalError' }),
    },
  };
}

