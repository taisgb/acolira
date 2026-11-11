import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { SessionItemRepository } from '../../src/modules/session-items/repository.js';
import type { Identity } from '../../src/security/authentication.js';

const actor: Identity = { userId: '01996c00-0000-7000-8000-000000000001', role: 'PSYCHOLOGIST' };
const patient = '01996c00-0000-7000-8000-000000000002';
const item = '01996c00-0000-7000-8000-000000000003';
function fixture(allowed: boolean) {
  const queries: Array<{ sql: string; values?: unknown[] }> = [];
  const release = vi.fn();
  const client = { release, query: vi.fn(async (sql: string, values?: unknown[]) => {
    queries.push({ sql, ...(values ? { values } : {}) });
    return { rows: sql.includes('can_access_patient') ? [{ allowed }] : [], rowCount: 0 };
  }) };
  const connect = vi.fn(async () => client);
  return { repository: new SessionItemRepository({ connect } as unknown as pg.Pool), queries, release, connect };
}

describe('shared session repository authorization boundary', () => {
  it.each(['PATIENT', 'ADMIN'] as const)('rejects %s before connecting', async role => {
    const f = fixture(true);
    await expect(f.repository.shared({ ...actor, role }, patient, 20, 0)).rejects.toMatchObject({ statusCode: 403 });
    expect(f.connect).not.toHaveBeenCalled();
  });
  it.each(['list', 'download', 'stream'] as const)('denies %s before reading content and rolls back', async mode => {
    const f = fixture(false);
    const operation = mode === 'list' ? f.repository.shared(actor, patient, 20, 0) : mode === 'download' ? f.repository.sharedAudio(actor, patient, item) : f.repository.sharedAudioStream(actor, patient, item);
    await expect(operation).rejects.toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
    expect(f.queries.some(q => q.sql.includes('FROM app.session_items'))).toBe(false);
    expect(f.queries.at(-1)?.sql).toBe('ROLLBACK');
    expect(f.release).toHaveBeenCalledWith(false);
  });
  it('binds actor, checks access, reads within RLS transaction and commits', async () => {
    const f = fixture(true);
    await expect(f.repository.shared(actor, patient, 20, 40)).resolves.toEqual([]);
    expect(f.queries[0]?.sql).toBe('BEGIN');
    expect(f.queries[1]?.values).toEqual([actor.userId, actor.role, '']);
    expect(f.queries[2]?.values).toEqual([patient]);
    expect(f.queries[3]?.sql).toContain('deleted_at IS NULL');
    expect(f.queries[3]?.values).toEqual([patient, 20, 40, null]);
    expect(f.queries.at(-1)?.sql).toBe('COMMIT');
    expect(f.release).toHaveBeenCalledWith(false);
  });
  it('applies the optional period lower bound as a bound parameter, never interpolated', async () => {
    const f = fixture(true);
    const from = '2026-01-01T00:00:00.000Z';
    await expect(f.repository.shared(actor, patient, 20, 0, from)).resolves.toEqual([]);
    expect(f.queries[3]?.sql).toContain('authored_at>=$4');
    expect(f.queries[3]?.sql).not.toContain(from);
    expect(f.queries[3]?.values).toEqual([patient, 20, 0, from]);
  });
  it('scopes audio streaming to patient, item and AUDIO without exposing other rows', async () => {
    const f = fixture(true);
    await expect(f.repository.sharedAudioStream(actor, patient, item)).resolves.toBeUndefined();
    expect(f.queries[3]?.sql).toContain("type='AUDIO'");
    expect(f.queries[3]?.sql).toContain('patient_id=$2');
    expect(f.queries[3]?.values).toEqual([item, patient]);
  });
});
