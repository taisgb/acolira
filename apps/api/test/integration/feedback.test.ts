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
          {
            id:
              submitted.json().id,
            userRole:
              'PATIENT',
            category:
              'SUGGESTION',
            hasMessage: true,
            route: '/app',
            clientVersion: null,
            status: 'NEW',
            contactAllowed: false,
            createdAt:
              expect.any(String),
            updatedAt:
              expect.any(String),
          },
        ]),
      );

      // Minimisation: raw JSON carries neither the free text nor the author id.
      expect(listed.body).not.toContain(
        'Seria útil explicar',
      );
      expect(listed.body).not.toContain(
        patient.userId,
      );
      expect(listed.body).not.toMatch(
        /"message"|"userId"|message_encrypted|ciphertext/i,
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

  describe('audited reveal of the free text', () => {
    const text =
      'Minha paciente Joana relatou ideação durante a sessão.';
    const reason =
      'Investigar erro reportado no chamado 123';

    async function submit(
      role: 'PATIENT' | 'PSYCHOLOGIST' = 'PATIENT',
    ) {
      const author = await user(role);
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/feedback',
        headers: bearer(
          author.pair.accessToken,
        ),
        payload: {
          category: 'BUG',
          message: text,
          contactAllowed: true,
        },
      });
      expect(res.statusCode, res.body).toBe(201);
      return {
        author,
        id: res.json().id as string,
      };
    }

    const reveal = (
      id: string,
      token: string | undefined,
      payload: unknown = { reason },
    ) =>
      app.inject({
        method: 'POST',
        url: `/api/v1/admin/feedback/${id}/reveal`,
        headers: token ? bearer(token) : {},
        payload: payload as object,
      });

    it('denies unauthenticated, patient and psychologist callers', async () => {
      const { id, author } = await submit('PATIENT');
      const pro = await user('PSYCHOLOGIST');

      expect(
        (await reveal(id, undefined)).statusCode,
      ).toBe(401);

      for (const who of [author, pro]) {
        const res = await reveal(
          id,
          who.pair.accessToken,
        );
        expect(res.statusCode).toBe(403);
        expect(res.body).not.toContain(text);
      }

      const audited = await db.admin.query(
        "SELECT 1 FROM app.audit_logs WHERE action='ADMIN_FEEDBACK_REVEALED' AND resource_id=$1",
        [id],
      );
      expect(audited.rowCount).toBe(0);
    });

    it('denies an ADMIN session without a valid MFA at the database', async () => {
      const { id } = await submit();
      const adminPair = await signedAdmin();
      const claims = (
        await db.admin.query(
          "SELECT s.id FROM app.sessions s JOIN app.users u ON u.id=s.user_id WHERE u.role='ADMIN' ORDER BY s.created_at DESC LIMIT 1",
        )
      ).rows[0];
      await db.admin.query(
        'UPDATE app.sessions SET mfa_verified_at=NULL WHERE id=$1',
        [claims.id],
      );

      const res = await reveal(
        id,
        adminPair.accessToken,
      );
      expect([401, 403]).toContain(res.statusCode);
      expect(res.body).not.toContain(text);
    });

    it('rejects a missing, short, long or extra-field body', async () => {
      const { id } = await submit();
      const { accessToken } = await signedAdmin();

      for (const payload of [
        {},
        { reason: '' },
        { reason: 'curto' },
        { reason: 'x'.repeat(201) },
        { reason, extra: true },
      ]) {
        const res = await reveal(
          id,
          accessToken,
          payload,
        );
        expect(
          res.statusCode,
          JSON.stringify(payload).slice(0, 40),
        ).toBe(400);
      }

      expect(
        (
          await db.admin.query(
            "SELECT 1 FROM app.audit_logs WHERE action='ADMIN_FEEDBACK_REVEALED' AND resource_id=$1",
            [id],
          )
        ).rowCount,
      ).toBe(0);
    });

    it('returns 404 for an unknown feedback id and records nothing', async () => {
      const { accessToken } = await signedAdmin();
      const missing = v7();
      const res = await reveal(
        missing,
        accessToken,
      );
      expect(res.statusCode).toBe(404);
      expect(
        (
          await db.admin.query(
            "SELECT 1 FROM app.audit_logs WHERE action='ADMIN_FEEDBACK_REVEALED' AND resource_id=$1",
            [missing],
          )
        ).rowCount,
      ).toBe(0);
    });

    it('reveals the text with no-store and audits actor, id and reason but never the text', async () => {
      const { id, author } = await submit();
      const { accessToken } = await signedAdmin();

      const res = await reveal(id, accessToken, {
        reason: `  ${reason}  `,
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers['cache-control']).toBe(
        'no-store',
      );
      expect(res.json()).toEqual({
        id,
        userId: author.userId,
        message: text,
        revealedAt: expect.any(String),
      });

      const rows = (
        await db.admin.query(
          `SELECT a.actor_user_id, a.metadata_safe, u.role, to_jsonb(a)::text AS raw
           FROM app.audit_logs a JOIN app.users u ON u.id=a.actor_user_id
           WHERE a.action='ADMIN_FEEDBACK_REVEALED' AND a.resource_id=$1`,
          [id],
        )
      ).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0].role).toBe('ADMIN');
      expect(rows[0].metadata_safe).toEqual({
        reason,
      });
      expect(rows[0].raw).not.toContain('Joana');

      // Listing keeps working and still has no text after a reveal.
      const listed = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/feedback',
        headers: bearer(accessToken),
      });
      expect(listed.body).not.toContain('Joana');
    });

    it('rate-limits repeated reveals', async () => {
      const { id } = await submit();
      const { accessToken } = await signedAdmin();
      const statuses: number[] = [];
      for (let i = 0; i < 7; i++)
        statuses.push(
          (await reveal(id, accessToken)).statusCode,
        );
      expect(statuses.slice(0, 5)).toEqual(
        Array(5).fill(200),
      );
      expect(statuses).toContain(429);
    });
  });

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
