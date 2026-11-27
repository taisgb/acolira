import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { GoalService } from '../../src/modules/goals/service.js';

// DB-006: update/observe localizam a meta por id (care_api.get_care_goal), nunca pela lista limitada a 100.
const patient = { userId: '01996c00-0000-7000-8000-000000000222', role: 'PATIENT' as const };
const psych = { userId: '01996c00-0000-7000-8000-000000000111', role: 'PSYCHOLOGIST' as const };
const goalId = '01996c00-0000-7000-8000-000000000333';
const definition = { title: 'Pausas', measurement: 'Minutos', unit: 'minutos', baseline: 0, target: 15, trackingType: 'QUANTITATIVE' as const };
const stored = { id: goalId, patient_id: patient.userId, psychologist_id: psych.userId, definition_encrypted: { ciphertext: 'x' }, status: 'ACTIVE', version: 2, created_at: '2026-01-01T00:00:00.000Z', accepted_at: '2026-01-02T00:00:00.000Z', observations: [] };

function setup(rows: unknown) {
  const sql: string[] = [];
  const client = { query: vi.fn(async (text: string) => { sql.push(text); return { rows: [{ result: text.includes('get_care_goal') ? rows : true }] }; }) };
  const pool = { connect: vi.fn(async () => ({ ...client, release: vi.fn() })) };
  const crypto = { decrypt: vi.fn(async () => JSON.stringify(definition)), encrypt: vi.fn(async () => ({ ciphertext: 'y' })) };
  return { service: new GoalService(pool as unknown as pg.Pool, crypto as unknown as CryptoService), sql };
}

describe('busca de meta por identificador', () => {
  it('retorna a meta quando a funcao SQL a devolve e undefined quando nao ha acesso', async () => {
    const found = setup([stored]);
    expect((await found.service.getById(patient, null, goalId))?.id).toBe(goalId);
    expect(found.sql.some(s => s.includes('care_api.get_care_goal'))).toBe(true);
    expect(found.sql.some(s => s.includes('list_care_goals'))).toBe(false);
    expect(await setup([]).service.getById(patient, null, goalId)).toBeUndefined();
  });
  it('recusa perfis nao autorizados sem consultar o banco', async () => {
    const { service, sql } = setup([stored]);
    await expect(service.getById({ userId: patient.userId, role: 'ADMIN' } as never, null, goalId)).rejects.toMatchObject({ code: 'ACCESS_DENIED' });
    expect(sql).toHaveLength(0);
  });
  it('observe e update nao usam list_care_goals', async () => {
    const o = setup([stored]);
    await o.service.observe(patient, goalId, { value: 3 }).catch(() => undefined);
    expect(o.sql.some(s => s.includes('list_care_goals'))).toBe(false);
    const u = setup([stored]);
    await u.service.update(psych, patient.userId, goalId, { ...definition, expectedVersion: 2 }).catch(() => undefined);
    expect(u.sql.some(s => s.includes('list_care_goals'))).toBe(false);
  });
});
