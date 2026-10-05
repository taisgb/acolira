import { createHmac } from 'node:crypto';
import { afterEach, expect, it } from 'vitest';

import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import type { AuthService } from '../../src/modules/auth/service.js';

const secret = 'test-only-origin-secret-'.repeat(3);

const apps: Awaited<ReturnType<typeof buildApp>>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.close()));
});

async function create() {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://localhost/acolira_test',
    LOG_LEVEL: 'silent',
    BFF_ORIGIN_SECRET: secret,
  });

  const auth = {
    authenticate: async (header: string) => {
      if (!['Bearer a', 'Bearer b'].includes(header)) {
        throw new Error('invalid');
      }

      return {
        identity: {
          userId: header,
          role: 'PATIENT',
        },
        sessionId: 'test',
      };
    },
  } as unknown as AuthService;

  const app = await buildApp(config, {
    auth,
    checkDatabase: async () => {},
  });

  apps.push(app);

  app.get(
    '/api/v1/test-rate',
    {
      config: {
        rateLimit: {
          max: 2,
          timeWindow: 60000,
        },
      },
    },
    async () => ({ ok: true }),
  );

  app.get(
    '/api/v1/test-public',
    {
      config: {
        public: true,
        rateLimit: {
          max: 2,
          timeWindow: 60000,
        },
      },
    },
    async () => ({ ok: true }),
  );

  return app;
}

it('separates verified users behind the same BFF IP', async () => {
  const app = await create();

  for (const token of ['a', 'b']) {
    for (let i = 0; i < 2; i += 1) {
      const response = await app.inject({
        url: '/api/v1/test-rate',
        headers: {
          authorization: `Bearer ${token}`,
        },
      });

      expect(response.statusCode).toBe(200);
    }

    const response = await app.inject({
      url: '/api/v1/test-rate',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    expect(response.statusCode).toBe(429);
  }
});

function headers(
  ip: string,
  time = String(Date.now()),
  path = '/api/v1/test-public',
) {
  return {
    'x-acolira-client-ip': ip,
    'x-acolira-origin-time': time,
    'x-acolira-origin-signature': createHmac('sha256', secret)
      .update(`${time}\nGET\n${path}\n${ip}`)
      .digest('hex'),
  };
}

it('separates signed origins and rejects browser spoofing, expired and wrong-path signatures', async () => {
  const app = await create();

  for (const ip of ['192.0.2.1', '192.0.2.2']) {
    for (let i = 0; i < 2; i += 1) {
      const response = await app.inject({
        url: '/api/v1/test-public',
        headers: headers(ip),
      });

      expect(response.statusCode).toBe(200);
    }

    const response = await app.inject({
      url: '/api/v1/test-public',
      headers: headers(ip),
    });

    expect(response.statusCode).toBe(429);
  }

  const attempts = [
    {
      'x-forwarded-for': '192.0.2.55',
    },
    headers('192.0.2.56', String(Date.now() - 60000)),
    headers('192.0.2.57', String(Date.now()), '/wrong'),
  ];

  for (const [index, attempt] of attempts.entries()) {
    const response = await app.inject({
      url: '/api/v1/test-public',
      headers: attempt,
    });

    expect(response.statusCode).toBe(index < 2 ? 200 : 429);
  }
});
