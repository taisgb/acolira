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
import { createTestDatabase, migrationDirectory, rollbackThroughMigration } from './helpers/database.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';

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
            resolvedAt: null,
            purgeDueAt:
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
    const justification =
      'Investigar erro reportado no chamado 123';
    const codes = [
      'AUTHOR_SUPPORT',
      'BUG_INVESTIGATION',
      'SECURITY_OR_ABUSE',
      'DATA_SUBJECT_REQUEST',
    ] as const;
    const auditRows = (id: string) =>
      db.admin.query(
        "SELECT a.metadata_safe, to_jsonb(a)::text AS raw FROM app.audit_logs a WHERE a.action='ADMIN_FEEDBACK_REVEALED' AND a.resource_id=$1 ORDER BY a.created_at",
        [id],
      );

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
      payload: unknown = { reasonCode: 'BUG_INVESTIGATION' },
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

    it('rejects invalid bodies: missing/unknown code, OTHER without justification, short/long justification, legacy reason, extras', async () => {
      const { id } = await submit();
      let accessToken = '';
      let n = 0;

      for (const payload of [
        {},
        { reasonCode: 'NOPE' },
        { reasonCode: 'bug_investigation' },
        { reasonCode: 'OTHER' },
        { reasonCode: 'OTHER', justification: 'curto' },
        { reasonCode: 'OTHER', justification: '   curto    ' },
        { reasonCode: 'AUTHOR_SUPPORT', justification: '' },
        { reasonCode: 'AUTHOR_SUPPORT', justification: 'curto' },
        { reasonCode: 'AUTHOR_SUPPORT', justification: 'x'.repeat(201) },
        { reason: justification },
        { reasonCode: 'AUTHOR_SUPPORT', reason: justification },
        { reasonCode: 'AUTHOR_SUPPORT', extra: true },
      ]) {
        // The reveal route is rate-limited per user (5/min): rotate admins.
        if (n++ % 4 === 0) accessToken = (await signedAdmin()).accessToken;
        const res = await reveal(id, accessToken, payload);
        expect(
          res.statusCode,
          JSON.stringify(payload).slice(0, 60),
        ).toBe(400);
        expect(res.body).not.toContain('Joana');
      }

      expect((await auditRows(id)).rowCount).toBe(0);
    });

    it('enforces the reason rules in the database function too', async () => {
      const { id } = await submit();
      await signedAdmin();
      const session = (
        await db.admin.query(
          "SELECT s.id, s.user_id FROM app.sessions s JOIN app.users u ON u.id=s.user_id WHERE u.role='ADMIN' ORDER BY s.created_at DESC LIMIT 1",
        )
      ).rows[0];
      const identity = {
        userId: session.user_id as string,
        role: 'ADMIN' as const,
        sessionId: session.id as string,
      };
      const call = (code: string | null, just: string | null) =>
        withIdentity(db.runtime, identity, (c) =>
          c.query(
            'SELECT admin_api.reveal_product_feedback($1,$2,$3) AS result',
            [id, code, just],
          ),
        );
      for (const [code, just] of [
        ['NOPE', null],
        [null, null],
        ['OTHER', null],
        ['OTHER', '  curto '],
        ['AUTHOR_SUPPORT', 'curto'],
        ['AUTHOR_SUPPORT', 'x'.repeat(201)],
      ] as const)
        await expect(call(code, just), `${code}/${just}`).rejects.toMatchObject({ code: '22023' });
      expect((await auditRows(id)).rowCount).toBe(0);
      await expect(call('AUTHOR_SUPPORT', null)).resolves.toBeDefined();
      expect((await auditRows(id)).rowCount).toBe(1);
    });

    it('the audit CHECK accepts legacy {reason} records and rejects malformed new ones', async () => {
      const { id } = await submit();
      const ins = (meta: object) =>
        db.admin.query(
          "INSERT INTO app.audit_logs(action,resource_type,resource_id,metadata_safe) VALUES('ADMIN_FEEDBACK_REVEALED','product_feedback',$1,$2::jsonb)",
          [id, JSON.stringify(meta)],
        );
      await expect(ins({ reason: justification })).resolves.toBeDefined();
      await expect(ins({ reasonCode: 'OTHER', justification })).resolves.toBeDefined();
      await expect(ins({ reasonCode: 'AUTHOR_SUPPORT' })).resolves.toBeDefined();
      for (const bad of [
        { reasonCode: 'OTHER' },
        { reasonCode: 'NOPE' },
        { reasonCode: 'AUTHOR_SUPPORT', justification: 'curto' },
        { reasonCode: 'AUTHOR_SUPPORT', message: 'texto' },
        { reason: justification, reasonCode: 'AUTHOR_SUPPORT' },
        { justification },
      ])
        await expect(ins(bad), JSON.stringify(bad)).rejects.toThrow(/audit_logs_metadata_safe_check/);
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

    it.each(codes)('reveals with %s and no justification, auditing only the code', async (reasonCode) => {
      const { id, author } = await submit();
      const { accessToken } = await signedAdmin();

      const res = await reveal(id, accessToken, { reasonCode });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.json()).toEqual({
        id,
        userId: author.userId,
        message: text,
        revealedAt: expect.any(String),
      });
      const rows = (await auditRows(id)).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0].metadata_safe).toEqual({ reasonCode });
      expect(rows[0].raw).not.toContain('Joana');
    });

    it('accepts an optional justification for a predefined reason and audits actor, code and justification but never the text', async () => {
      const { id, author } = await submit();
      const { accessToken } = await signedAdmin();

      const res = await reveal(id, accessToken, {
        reasonCode: 'SECURITY_OR_ABUSE',
        justification: `  ${justification}  `,
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json().userId).toBe(author.userId);

      const rows = (
        await db.admin.query(
          `SELECT a.metadata_safe, u.role, to_jsonb(a)::text AS raw
           FROM app.audit_logs a JOIN app.users u ON u.id=a.actor_user_id
           WHERE a.action='ADMIN_FEEDBACK_REVEALED' AND a.resource_id=$1`,
          [id],
        )
      ).rows;
      expect(rows).toHaveLength(1);
      expect(rows[0].role).toBe('ADMIN');
      expect(rows[0].metadata_safe).toEqual({
        reasonCode: 'SECURITY_OR_ABUSE',
        justification,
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

    it('reveals with OTHER when a justification is given', async () => {
      const { id } = await submit();
      const { accessToken } = await signedAdmin();
      const res = await reveal(id, accessToken, {
        reasonCode: 'OTHER',
        justification,
      });
      expect(res.statusCode, res.body).toBe(200);
      expect((await auditRows(id)).rows[0].metadata_safe).toEqual({
        reasonCode: 'OTHER',
        justification,
      });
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

  it('0064 rolls back to the 0063 state (legacy audit kept, new format dropped) and reapplies', async () => {
    const { id } = await (async () => {
      const author = await user('PATIENT');
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/feedback',
        headers: bearer(author.pair.accessToken),
        payload: { category: 'BUG', message: 'relato de teste', contactAllowed: false },
      });
      return { id: res.json().id as string };
    })();
    const ins = (meta: object) =>
      db.admin.query(
        "INSERT INTO app.audit_logs(action,resource_type,resource_id,metadata_safe) VALUES('ADMIN_FEEDBACK_REVEALED','product_feedback',$1,$2::jsonb)",
        [id, JSON.stringify(meta)],
      );
    const legacy = 'Motivo legado de dez caracteres';
    await ins({ reason: legacy });
    await ins({ reasonCode: 'AUTHOR_SUPPORT' });
    const sig = (s: string) =>
      db.admin.query('SELECT to_regprocedure($1) IS NOT NULL AS present', [s]).then((r) => r.rows[0].present as boolean);

    const removed = await rollbackThroughMigration(db.migrator, '0064_feedback_reveal_reason_codes.up.sql');
    try {
      expect(await sig('admin_api.reveal_product_feedback(uuid,text)')).toBe(true);
      expect(await sig('admin_api.reveal_product_feedback(uuid,text,text)')).toBe(false);
      const kept = (
        await db.admin.query(
          "SELECT metadata_safe FROM app.audit_logs WHERE action='ADMIN_FEEDBACK_REVEALED' AND resource_id=$1 ORDER BY created_at",
          [id],
        )
      ).rows.map((r) => r.metadata_safe);
      expect(kept).toEqual([{ reason: legacy }, {}]);
    } finally {
      await migrate(db.migrator, migrationDirectory, 'up', removed);
    }
    expect(await sig('admin_api.reveal_product_feedback(uuid,text,text)')).toBe(true);
    expect(await sig('admin_api.reveal_product_feedback(uuid,text)')).toBe(false);
  });
});

// Retention, PHASE 1 (simulation only). Nothing here may delete, null or change a free text.
describe.sequential('feedback retention simulation (phase 1, non-destructive)', () => {
  const DAY = 86_400_000;
  const text = 'Relato sigiloso da paciente Maria sobre ideação';
  const stored = { v: 1, ct: 'ciphertext-opaque' };

  async function submitVia(role: 'PATIENT' | 'PSYCHOLOGIST' = 'PATIENT') {
    const author = await user(role);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/feedback',
      headers: bearer(author.pair.accessToken),
      payload: { category: 'BUG', message: text, contactAllowed: false },
    });
    expect(res.statusCode, res.body).toBe(201);
    return { author, id: res.json().id as string };
  }

  const patchStatus = (id: string, token: string, status: string) =>
    app.inject({ method: 'PATCH', url: `/api/v1/admin/feedback/${id}`, headers: bearer(token), payload: { status } });

  const row = async (id: string) =>
    (await db.admin.query('SELECT status,resolved_at,retention_anchor_at,updated_at,message_encrypted::text AS msg FROM app.product_feedback WHERE id=$1', [id])).rows[0];

  // Fixture inserted by the migrator/superuser with a controlled state. The trigger sets resolved_at;
  // the test then rewrites resolved_at/retention_anchor_at (an UPDATE that does not list status, so no trigger).
  async function seed(authorId: string, status: string, opts: { resolvedDaysAgo?: number; anchorDaysAgo?: number } = {}) {
    const id = v7();
    await db.admin.query(
      "INSERT INTO app.product_feedback(id,user_id,user_role,category,message_encrypted,status) VALUES($1,$2,'PATIENT','BUG',$3::jsonb,$4)",
      [id, authorId, JSON.stringify(stored), status],
    );
    if (opts.resolvedDaysAgo !== undefined)
      await db.admin.query("UPDATE app.product_feedback SET resolved_at=now()-($2||' days')::interval WHERE id=$1", [id, String(opts.resolvedDaysAgo)]);
    if (opts.anchorDaysAgo !== undefined)
      await db.admin.query("UPDATE app.product_feedback SET retention_anchor_at=now()-($2||' days')::interval WHERE id=$1", [id, String(opts.anchorDaysAgo)]);
    return id;
  }

  const fingerprint = async () =>
    (await db.admin.query(
      "SELECT count(*)::int AS n, count(message_encrypted)::int AS msgs, md5(COALESCE(string_agg(to_jsonb(f)::text,'|' ORDER BY f.id),'')) AS h FROM app.product_feedback f",
    )).rows[0];

  const simulate = (token: string | undefined, query = '') =>
    app.inject({ method: 'GET', url: `/api/v1/admin/feedback/retention-simulation${query}`, headers: token ? bearer(token) : {} });

  it('resolved_at: NEW->RESOLVED sets it, RESOLVED->REJECTED preserves it, reopening clears it (any path)', async () => {
    const { id } = await submitVia();
    const { accessToken } = await signedAdmin();
    expect((await row(id)).resolved_at).toBeNull();

    expect((await patchStatus(id, accessToken, 'RESOLVED')).statusCode).toBe(204);
    const resolved = await row(id);
    expect(resolved.resolved_at).toBeInstanceOf(Date);
    expect(Math.abs(Date.now() - resolved.resolved_at.getTime())).toBeLessThan(60_000);

    // Age it (no status in the SET list), then RESOLVED -> REJECTED must keep the original date.
    await db.admin.query("UPDATE app.product_feedback SET resolved_at=now()-interval '100 days' WHERE id=$1", [id]);
    const aged = (await row(id)).resolved_at.getTime();
    expect((await patchStatus(id, accessToken, 'REJECTED')).statusCode).toBe(204);
    expect((await row(id)).resolved_at.getTime()).toBe(aged);

    expect((await patchStatus(id, accessToken, 'REVIEWING')).statusCode).toBe(204);
    expect((await row(id)).resolved_at).toBeNull();

    // Direct update by the migrator (not through the admin function) is covered by the trigger too.
    await db.migrator.query("UPDATE app.product_feedback SET status='RESOLVED' WHERE id=$1", [id]);
    expect((await row(id)).resolved_at).toBeInstanceOf(Date);
    await db.migrator.query("UPDATE app.product_feedback SET status='NEW' WHERE id=$1", [id]);
    expect((await row(id)).resolved_at).toBeNull();
  });

  it('the CHECK rejects an inconsistent resolved_at/status pair; direct INSERT as RESOLVED gets a date', async () => {
    const { author, id } = await submitVia();
    await expect(db.migrator.query('UPDATE app.product_feedback SET resolved_at=now() WHERE id=$1', [id])).rejects.toMatchObject({ code: '23514' });
    const inserted = await seed(author.userId, 'REJECTED');
    expect((await row(inserted)).resolved_at).toBeInstanceOf(Date);
    const fresh = await seed(author.userId, 'PLANNED');
    const r = await row(fresh);
    expect(r.resolved_at).toBeNull();
    expect(Math.abs(r.retention_anchor_at.getTime() - Date.now())).toBeLessThan(60_000);
  });

  it('simulation: rules, dates and would_purge_now (91d vs 89d, NEW 181d, REVIEWING/PLANNED not subject)', async () => {
    const { author } = await submitVia();
    const { accessToken } = await signedAdmin();
    const r91 = await seed(author.userId, 'RESOLVED', { resolvedDaysAgo: 91 });
    const r89 = await seed(author.userId, 'RESOLVED', { resolvedDaysAgo: 89 });
    const rej91 = await seed(author.userId, 'REJECTED', { resolvedDaysAgo: 91 });
    const rev65 = await seed(author.userId, 'RESOLVED', { resolvedDaysAgo: 65 });
    const n181 = await seed(author.userId, 'NEW', { anchorDaysAgo: 181 });
    const n179 = await seed(author.userId, 'NEW', { anchorDaysAgo: 179 });
    const nRecentAnchor = await seed(author.userId, 'NEW', { anchorDaysAgo: 1 });
    await db.admin.query("UPDATE app.product_feedback SET created_at=now()-interval '400 days' WHERE id=$1", [nRecentAnchor]);
    const reviewing = await seed(author.userId, 'REVIEWING', { anchorDaysAgo: 400 });
    const planned = await seed(author.userId, 'PLANNED', { anchorDaysAgo: 400 });

    const res = await simulate(accessToken, '?limit=100');
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    const body = res.json();
    expect(body.simulation).toBe(true);
    type Item = { id: string; purgeDueAt: string; wouldPurgeNow: boolean };
    const byId = new Map<string, Item>((body.items as Item[]).map((i) => [i.id, i]));
    const dbDue = async (id: string) => (await row(id)).resolved_at.getTime();

    expect(byId.get(r91)).toMatchObject({ rule: 'RESOLVED_90D', wouldPurgeNow: true, status: 'RESOLVED' });
    expect(new Date(byId.get(r91)!.purgeDueAt).getTime()).toBe((await dbDue(r91)) + 90 * DAY);
    expect(byId.get(r89)).toMatchObject({ rule: 'RESOLVED_90D', wouldPurgeNow: false });
    expect(new Date(byId.get(r89)!.purgeDueAt).getTime()).toBe((await dbDue(r89)) + 90 * DAY);
    expect(byId.get(rej91)).toMatchObject({ rule: 'RESOLVED_90D', wouldPurgeNow: true, status: 'REJECTED' });
    expect(byId.get(rev65)).toMatchObject({ rule: 'RESOLVED_90D', wouldPurgeNow: false });
    expect(byId.get(n181)).toMatchObject({ rule: 'NEW_180D', wouldPurgeNow: true });
    expect(byId.get(n179)).toMatchObject({ rule: 'NEW_180D', wouldPurgeNow: false });
    // The 180 days count from the anchor (deployment/creation), not from an old created_at.
    expect(byId.get(nRecentAnchor)).toMatchObject({ rule: 'NEW_180D', wouldPurgeNow: false });
    for (const id of [reviewing, planned]) expect(byId.get(id)).toMatchObject({ rule: 'NOT_SUBJECT', purgeDueAt: null, wouldPurgeNow: false });

    // Aggregate summary equals an independent count over the table.
    const exp = (await db.admin.query(`
      WITH b AS (SELECT CASE WHEN status IN ('RESOLVED','REJECTED') THEN 'R' WHEN status='NEW' THEN 'N' END r,
        CASE WHEN status IN ('RESOLVED','REJECTED') THEN resolved_at+interval '90 days' WHEN status='NEW' THEN retention_anchor_at+interval '180 days' END due FROM app.product_feedback)
      SELECT count(*)::int total, count(*) FILTER (WHERE r IS NULL)::int notsub,
       count(*) FILTER (WHERE due<=now())::int now_all, count(*) FILTER (WHERE r='R' AND due<=now())::int now_r, count(*) FILTER (WHERE r='N' AND due<=now())::int now_n,
       count(*) FILTER (WHERE due>now() AND due<=now()+interval '30 days')::int nx, count(*) FILTER (WHERE r='R' AND due>now() AND due<=now()+interval '30 days')::int nx_r,
       count(*) FILTER (WHERE r='N' AND due>now() AND due<=now()+interval '30 days')::int nx_n FROM b`)).rows[0];
    expect(body.summary).toMatchObject({
      resolvedDays: 90, newDays: 180, totalWithMessage: exp.total, notSubject: exp.notsub,
      wouldPurgeNow: exp.now_all, wouldPurgeNowByRule: { RESOLVED_90D: exp.now_r, NEW_180D: exp.now_n },
      dueNext30Days: exp.nx, dueNext30DaysByRule: { RESOLVED_90D: exp.nx_r, NEW_180D: exp.nx_n },
    });
    expect(exp.now_r).toBeGreaterThanOrEqual(2);
    expect(exp.nx_r).toBeGreaterThanOrEqual(1); // rev65 is due in 25 days
    // Overdue items come first.
    const flags = (body.items as Item[]).map((i) => i.wouldPurgeNow);
    expect(flags.indexOf(false)).toBeGreaterThanOrEqual(flags.lastIndexOf(true));

    // The admin listing carries the additive fields.
    const list = await app.inject({ method: 'GET', url: '/api/v1/admin/feedback?limit=100', headers: bearer(accessToken) });
    const rows = list.json() as Array<{ id: string; resolvedAt: string | null; purgeDueAt: string | null }>;
    const listed = rows.find((i) => i.id === r91)!;
    expect(listed.resolvedAt).toBe(new Date(await dbDue(r91)).toISOString());
    expect(listed.purgeDueAt).toBe(byId.get(r91)!.purgeDueAt);
    expect(rows.find((i) => i.id === reviewing)).toMatchObject({ resolvedAt: null, purgeDueAt: null });
  });

  it('calling the simulation changes nothing: rows, texts, updated_at and has_message are identical', async () => {
    const { author } = await submitVia();
    const { accessToken } = await signedAdmin();
    await seed(author.userId, 'RESOLVED', { resolvedDaysAgo: 120 });
    await seed(author.userId, 'NEW', { anchorDaysAgo: 200 });
    const before = await fingerprint();
    const hasMessage = async () => (await db.admin.query('SELECT bool_and(message_encrypted IS NOT NULL) AS ok FROM app.product_feedback')).rows[0].ok;
    expect(await hasMessage()).toBe(true);
    const audits = async () => Number((await db.admin.query('SELECT count(*) FROM app.audit_logs')).rows[0].count);
    const auditsBefore = await audits();
    for (let i = 0; i < 3; i++) expect((await simulate(accessToken)).statusCode).toBe(200);
    expect(await fingerprint()).toEqual(before);
    expect(await hasMessage()).toBe(true);
    expect(await audits()).toBe(auditsBefore);
    expect((await db.admin.query("SELECT provolatile FROM pg_proc WHERE oid='admin_api.simulate_product_feedback_retention(integer,integer)'::regprocedure")).rows[0].provolatile).toBe('s');
  });

  it('is admin+MFA only; response has neither the free text nor the author id', async () => {
    const { author, id } = await submitVia();
    const psychologist = await user('PSYCHOLOGIST');
    expect((await simulate(undefined)).statusCode).toBe(401);
    expect((await simulate(author.pair.accessToken)).statusCode).toBe(403);
    expect((await simulate(psychologist.pair.accessToken)).statusCode).toBe(403);

    const { accessToken } = await signedAdmin();
    const session = (await db.admin.query("SELECT s.id FROM app.sessions s JOIN app.users u ON u.id=s.user_id WHERE u.role='ADMIN' ORDER BY s.created_at DESC LIMIT 1")).rows[0];
    const ok = await simulate(accessToken, '?limit=100');
    expect(ok.statusCode).toBe(200);
    expect(ok.body).toContain(id);
    expect(ok.body).not.toContain(text);
    expect(ok.body).not.toContain(author.userId);
    expect(ok.body.toLowerCase()).not.toMatch(/"userid"|user_id|"message"|ciphertext/);
    expect((simulateKeys(ok.json()))).toEqual(['id', 'status', 'category', 'rule', 'purgeDueAt', 'wouldPurgeNow'].sort());

    // Invalid pagination is rejected; the database function also refuses callers without a live MFA session.
    expect((await simulate(accessToken, '?limit=0')).statusCode).toBe(400);
    await db.admin.query('UPDATE app.sessions SET mfa_verified_at=NULL WHERE id=$1', [session.id]);
    const denied = await simulate(accessToken);
    expect([401, 403]).toContain(denied.statusCode);
    expect(denied.body).not.toContain(text);
  });

  it('rate-limits the simulation endpoint', async () => {
    const { accessToken } = await signedAdmin();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await simulate(accessToken)).statusCode);
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses).toContain(429);
  });

  it('0069 rollback and reapply: existing rows keep text and updated_at; resolved ones get the deployment date', async () => {
    const { author } = await submitVia();
    const removed = await rollbackThroughMigration(db.migrator, '0069_feedback_retention_simulation.up.sql');
    const cols = async () => (await db.admin.query("SELECT column_name FROM information_schema.columns WHERE table_schema='app' AND table_name='product_feedback'")).rows.map((r) => r.column_name as string);
    const fns = async () => (await db.admin.query("SELECT to_regprocedure('admin_api.simulate_product_feedback_retention(integer,integer)') IS NOT NULL AS sim, to_regprocedure('care_private.product_feedback_resolution()') IS NOT NULL AS trg")).rows[0];
    const old = new Date('2026-01-15T10:00:00Z');
    const ids: Record<string, string> = {};
    const idOf = (status: string) => ids[status]!;
    try {
      expect(await cols()).not.toContain('resolved_at');
      expect(await cols()).not.toContain('retention_anchor_at');
      expect(await fns()).toEqual({ sim: false, trg: false });
      // Legacy list still works at the 0063 shape.
      for (const status of ['RESOLVED', 'REJECTED', 'NEW', 'REVIEWING', 'PLANNED']) {
        ids[status] = v7();
        await db.admin.query(
          "INSERT INTO app.product_feedback(id,user_id,user_role,category,message_encrypted,status,created_at,updated_at) VALUES($1,$2,'PATIENT','BUG',$3::jsonb,$4,$5,$5)",
          [ids[status], author.userId, JSON.stringify({ ...stored, status }), status, old],
        );
      }
    } catch (error) {
      await migrate(db.migrator, migrationDirectory, 'up', removed);
      throw error;
    }
    const snap = async () => (await db.admin.query('SELECT id,status,updated_at,message_encrypted::text AS msg FROM app.product_feedback ORDER BY id')).rows;
    const beforeRows = await snap();
    const t0 = Date.now();
    await migrate(db.migrator, migrationDirectory, 'up', removed);
    const t1 = Date.now();

    expect(await cols()).toEqual(expect.arrayContaining(['resolved_at', 'retention_anchor_at']));
    expect(await fns()).toEqual({ sim: true, trg: true });
    // Text (byte for byte) and updated_at untouched for every existing row.
    expect(await snap()).toEqual(beforeRows);
    for (const status of ['RESOLVED', 'REJECTED']) {
      const r = await row(idOf(status));
      expect(r.resolved_at.getTime()).toBeGreaterThanOrEqual(t0 - 60_000);
      expect(r.resolved_at.getTime()).toBeLessThanOrEqual(t1 + 1000);
      expect(r.resolved_at.getTime()).not.toBe(old.getTime());
      expect(r.updated_at.getTime()).toBe(old.getTime());
    }
    for (const status of ['NEW', 'REVIEWING', 'PLANNED']) {
      const r = await row(idOf(status));
      expect(r.resolved_at).toBeNull();
      expect(r.retention_anchor_at.getTime()).toBeGreaterThan(old.getTime() + 30 * DAY); // implantation, not creation
    }
  });
});

function simulateKeys(body: { items: Array<Record<string, unknown>> }) {
  return Object.keys(body.items[0] ?? {}).sort();
}
