import { describe, expect, it } from 'vitest';
import { v7 } from 'uuid';
import type pg from 'pg';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { SessionItemService } from '../../src/modules/session-items/service.js';

// A pool that fails on use proves the capability answer does not depend on entitlements when storage is absent.
const unusablePool = { connect: () => { throw new Error('database must not be queried'); } } as unknown as pg.Pool;

describe('session item capabilities', () => {
  it('does not offer audio when private storage is not configured', async () => {
    const service = new SessionItemService(unusablePool, {} as CryptoService, null);
    await expect(service.capabilities({ userId: v7(), role: 'PATIENT' })).resolves.toEqual({ canCreateAudio: false, canManageDiscussion: true });
  });

  it('still rejects non-patients before answering', async () => {
    const service = new SessionItemService(unusablePool, {} as CryptoService, null);
    await expect(service.capabilities({ userId: v7(), role: 'PSYCHOLOGIST' })).rejects.toMatchObject({ code: 'ACCESS_DENIED' });
  });
});
