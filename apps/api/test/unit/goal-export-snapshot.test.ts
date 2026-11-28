import { describe, expect, it, vi } from 'vitest';
import type pg from 'pg';
import type { CryptoService } from '../../src/infrastructure/crypto/service.js';
import { GoalService } from '../../src/modules/goals/service.js';

// DB-005: a exportacao de metas usa o cliente transacional da exportacao, nunca uma segunda conexao do pool.
const patient = { userId: '01996c00-0000-7000-8000-000000000222', role: 'PATIENT' as const };
const goalId = '01996c00-0000-7000-8000-000000000333';
const definition = { title: 'Pausas', measurement: 'Perceber pausas', unit: '', baseline: null, target: null, trackingType: 'QUALITATIVE' as const };
const stored = { id: goalId, patient_id: patient.userId, psychologist_id: '01996c00-0000-7000-8000-000000000111', definition_encrypted: { ciphertext: 'x' }, status: 'ACTIVE', version: 2, created_at: '2026-01-01T00:00:00.000Z', accepted_at: '2026-01-02T00:00:00.000Z', observations: [] };

function setup() {
  const poolConnect = vi.fn(async () => { throw new Error('pool must not be used'); });
  const decrypt = vi.fn(async () => JSON.stringify(definition));
  const service = new GoalService({ connect: poolConnect } as unknown as pg.Pool, { decrypt } as unknown as CryptoService);
  return { service, poolConnect, decrypt };
}

describe('exportacao de metas no mesmo snapshot', () => {
  it('le pelo cliente recebido e nao abre conexao no pool', async () => {
    const { service, poolConnect, decrypt } = setup();
    const query = vi.fn(async () => ({ rows: [{ result: [stored] }] }));
    const goals = await service.exportAllIn(patient, { query } as unknown as pg.PoolClient);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query).toHaveBeenCalledWith('SELECT care_api.export_care_goals() AS result');
    expect(poolConnect).not.toHaveBeenCalled();
    expect(decrypt).toHaveBeenCalledWith({ ciphertext: 'x' }, { resource: 'care-goal', patientId: patient.userId, id: goalId });
    expect(goals).toHaveLength(1);
    expect(goals[0]).toMatchObject({ id: goalId, status: 'ACTIVE', version: 2 });
  });
  it('mantem o mapeamento de erros do banco e o limite de tamanho', async () => {
    const { service } = setup();
    const denied = vi.fn(async () => { throw Object.assign(new Error('denied'), { code: '42501' }); });
    await expect(service.exportAllIn(patient, { query: denied } as unknown as pg.PoolClient)).rejects.toMatchObject({ code: 'ACCESS_DENIED' });
    const tooMany = vi.fn(async () => ({ rows: [{ result: Array.from({ length: 10001 }, () => stored) }] }));
    await expect(service.exportAllIn(patient, { query: tooMany } as unknown as pg.PoolClient)).rejects.toMatchObject({ code: 'EXPORT_TOO_LARGE' });
  });
  it('recusa psicologa sem consultar o banco', async () => {
    const { service } = setup();
    const query = vi.fn();
    await expect(service.exportAllIn({ ...patient, role: 'PSYCHOLOGIST' }, { query } as unknown as pg.PoolClient)).rejects.toMatchObject({ code: 'ACCESS_DENIED' });
    expect(query).not.toHaveBeenCalled();
  });
});
