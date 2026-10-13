import { randomBytes } from 'node:crypto';
import { v7 } from 'uuid';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';

import { buildApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { LocalKeyProvider } from '../../src/infrastructure/crypto/providers.js';
import { withIdentity } from '../../src/infrastructure/database/transaction.js';
import { AdminService } from '../../src/modules/admin/service.js';
import { provisionAdmin } from '../../src/modules/admin/provision.js';
import { totp } from '../../src/modules/admin/totp.js';
import { loadAuthConfig } from '../../src/modules/auth/config.js';
import { AuthService } from '../../src/modules/auth/service.js';
import { FeedbackService } from '../../src/modules/feedback/service.js';
import { createTestDatabase } from './helpers/database.js';

const config = loadConfig({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'postgresql://localhost/acolira_test',
});

const authConfig = loadAuthConfig({
  JWT_SECRET_BASE64: randomBytes(32).toString('base64'),
});

const crypto = new CryptoService(
  new LocalKeyProvider(
    new Map([['test', randomBytes(32)]]),
    'test',
  ),
);

const password = randomBytes(24).toString('hex');

let db: Awaited<ReturnType<typeof createTestDatabase>>;
let auth: AuthService;
let admin: AdminService;
let feedback: FeedbackService;
let app: Awaited<ReturnType<typeof buildApp>>;

beforeAll(async () => {
  db = await createTestDatabase();

  auth = await AuthService.create(
    db.runtime,
    authConfig,
  );

  admin = await AdminService.create(
    db.runtime,
    crypto,
    authConfig,
  );

  feedback = new FeedbackService(
    db.runtime,
    crypto,
  );
});

beforeEach(async () => {
  app = await buildApp(config, {
    auth,
    admin,
    feedback,
    checkDatabase: async () => {},
  });
});

afterEach(async () => {
  await app.close();
});

afterAll(async () => {
  await db?.close();
});

async function user(
  role: 'PATIENT' | 'PSYCHOLOGIST' = 'PATIENT',
) {
  const email = `feedback-${v7()}@example.com`;

  await auth.register({
    email,
    password,
    role,
    displayName: 'Beta tester',
  });

  const pair = await auth.login(
    email,
    password,
  );

  const verified = await auth.authenticate(
    `Bearer ${pair.accessToken}`,
  );

  return {
    ...verified.identity,
    pair,
  };
}

async function signedAdmin() {
  const email = `admin-feedback-${v7()}@example.com`;

  const provisioned = await provisionAdmin(
    db.migrator,
    crypto,
    {
      mode: 'create',
      email,
      password,
      displayName: 'Operação',
    },
  );

  const secret = new URL(
    provisioned.otpauthUri,
  ).searchParams.get('secret')!;

  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    payload: {
      email,
      password,
      code: totp(
        secret,
        Math.floor(Date.now() / 30000),
      ),
    },
  });

  expect(
    login.statusCode,
    login.body,
  ).toBe(200);

  return login.json() as {
    accessToken: string;
  };
}

const bearer = (token: string) => ({
  authorization: `Bearer ${token}`,
});

describe.sequential('product feedback', () => {
  it(
    'accepts patient feedback, derives identity server-side and encrypts the message at rest',
    async () => {
      const patient = await user();

      const message =
        'O botão de voltar ficou confuso nesta tela.';

      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/feedback',
        headers: bearer(
          patient.pair.accessToken,
        ),
        payload: {
          category: 'CONFUSING',
          message,
          route: '/app/history',
          clientVersion: '0.28.0-beta',
          contactAllowed: true,
        },
      });

      expect(
        response.statusCode,
        response.body,
      ).toBe(201);

      expect(
        response.json(),
      ).toMatchObject({
        status: 'NEW',
      });

      const stored = (
        await db.admin.query(
          `
          SELECT
            user_id,
            user_role,
            category,
            message_encrypted,
            route,
            client_version,
            contact_allowed,
            status
          FROM app.product_feedback
          WHERE id = $1
          `,
          [response.json().id],
        )
      ).rows[0];

      expect(
        stored,
      ).toMatchObject({
        user_id: patient.userId,
        user_role: 'PATIENT',
        category: 'CONFUSING',
        route: '/app/history',
        client_version:
          '0.28.0-beta',
        contact_allowed: true,
        status: 'NEW',
      });

      expect(
        JSON.stringify(
          stored.message_encrypted,
        ),
      ).not.toContain(message);

      await expect(
        withIdentity(
          db.runtime,
          {
            userId:
              patient.userId,
            role:
              patient.role,
            ...(patient.sessionId
              ? {
                  sessionId:
                    patient.sessionId,
                }
              : {}),
          },
          (client) =>
            client.query(
              'SELECT * FROM app.product_feedback',
            ),
        ),
      ).rejects.toMatchObject({
        code: '42501',
      });
    },
  );

  it(
    'rejects mass assignment and route values that could capture query tokens',
    async () => {
      const patient = await user();

      const common = {
        headers: bearer(
          patient.pair.accessToken,
        ),
        method: 'POST' as const,
        url: '/api/v1/feedback',
      };

      const forged = await app.inject({
        ...common,
        payload: {
          category: 'BUG',
          message:
            'Erro ao salvar o registro.',
          userId: v7(),
          status: 'RESOLVED',
        },
      });

      expect(
        forged.statusCode,
      ).toBe(400);

      const tokenRoute =
        await app.inject({
          ...common,
          payload: {
            category: 'BUG',
            message:
              'Erro ao abrir convite.',
            route:
              '/accept-invitation?token=secret',
          },
        });

      expect(
        tokenRoute.statusCode,
      ).toBe(400);

      expect(
        tokenRoute.body,
      ).not.toContain('secret');
    },
  );

  it(
    'lets MFA-authenticated admin triage feedback while normal users cannot access the queue',
    async () => {
      const patient = await user();

      const submitted =
        await app.inject({
          method: 'POST',
          url: '/api/v1/feedback',
          headers: bearer(
            patient.pair.accessToken,
          ),
          payload: {
            category: 'SUGGESTION',
            message:
              'Seria útil explicar melhor este gráfico.',
            route: '/app',
            contactAllowed: false,
          },
        });

      expect(
        submitted.statusCode,
        submitted.body,
      ).toBe(201);

      const denied =
        await app.inject({
          method: 'GET',
          url: '/api/v1/admin/feedback',
          headers: bearer(
            patient.pair.accessToken,
          ),
        });

      expect(
        denied.statusCode,
      ).toBe(403);

      const adminPair =
        await signedAdmin();

      const listed =
        await app.inject({
          method: 'GET',
          url:
            '/api/v1/admin/feedback?status=NEW&category=SUGGESTION&role=PATIENT',
          headers: bearer(
            adminPair.accessToken,
          ),
        });

      expect(
        listed.statusCode,
        listed.body,
      ).toBe(200);

      expect(
        listed.json(),
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id:
              submitted.json().id,
            userId:
              patient.userId,
            userRole:
              'PATIENT',
            category:
              'SUGGESTION',
            message:
              'Seria útil explicar melhor este gráfico.',
            status: 'NEW',
            contactAllowed: false,
          }),
        ]),
      );

      const changed =
        await app.inject({
          method: 'PATCH',
          url:
            `/api/v1/admin/feedback/${submitted.json().id}`,
          headers: bearer(
            adminPair.accessToken,
          ),
          payload: {
            status:
              'REVIEWING',
          },
        });

      expect(
        changed.statusCode,
        changed.body,
      ).toBe(204);

      const stored = (
        await db.admin.query(
          `
          SELECT status
          FROM app.product_feedback
          WHERE id = $1
          `,
          [
            submitted.json().id,
          ],
        )
      ).rows[0];

      expect(
        stored.status,
      ).toBe('REVIEWING');
    },
  );

  it(
    'does not allow ADMIN identities to use the participant feedback endpoint',
    async () => {
      const adminPair =
        await signedAdmin();

      const response =
        await app.inject({
          method: 'POST',
          url: '/api/v1/feedback',
          headers: bearer(
            adminPair.accessToken,
          ),
          payload: {
            category: 'OTHER',
            message:
              'Admin should not submit here.',
          },
        });

      expect(
        response.statusCode,
      ).toBe(403);
    },
  );
});
