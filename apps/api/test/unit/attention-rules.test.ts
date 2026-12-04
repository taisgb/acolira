import { describe, expect, it } from 'vitest';
import { buildAttention, type AttentionRow } from '../../src/modules/care/attention-rules.js';

const now = Date.parse('2026-11-20T15:00:00.000Z');
const ago = (days: number) => new Date(now - days * 86400000);
const row = (o: Partial<AttentionRow> = {}): AttentionRow => ({
  patient_id: '01996c00-0000-7000-8000-000000000001', display_name: 'Pessoa', time_zone: 'America/Sao_Paulo',
  linked_since: ago(60), last_record_at: ago(1), recurrences: null, high_count: 0, high_code: null, high_name: null, high_intensity: null, high_at: null, ...o,
});

describe('attention rules: deterministic and descriptive', () => {
  it('ignores patients with recent records and no criteria', () => {
    expect(buildAttention([row()], now).total).toBe(0);
  });
  it('distinguishes never recorded from interrupted records', () => {
    const r = buildAttention([row({ patient_id: 'a', display_name: 'A', last_record_at: null }), row({ patient_id: 'b', display_name: 'B', last_record_at: ago(9) })], now);
    expect(r.items.map(i => i.reasons[0]!.code).sort()).toEqual(['INACTIVE', 'NEVER_RECORDED']);
  });
  it('does not flag newly linked patients without records', () => {
    expect(buildAttention([row({ last_record_at: null, linked_since: ago(3) })], now).total).toBe(0);
  });
  it('requires 3 distinct days for recurrence and picks the most frequent emotion', () => {
    const none = buildAttention([row({ recurrences: [{ code: 'SADNESS', name: 'Tristeza', days: 2 }] })], now);
    expect(none.total).toBe(0);
    const r = buildAttention([row({ recurrences: [{ code: 'JOY', name: 'Alegria', days: 3 }, { code: 'ANXIETY', name: 'Ansiedade', days: 5 }] })], now);
    expect(r.items[0]!.reasons[0]).toMatchObject({ code: 'EMOTION_RECURRENCE', emotionCode: 'ANXIETY', distinctDays: 5 });
  });
  it('consolidates criteria in one item per patient, high intensity first', () => {
    const r = buildAttention([row({ last_record_at: ago(8), recurrences: [{ code: 'ANGER', name: 'Raiva', days: 4 }], high_count: '2', high_code: 'ANGER', high_name: 'Raiva', high_intensity: 5, high_at: ago(8) })], now);
    expect(r.total).toBe(1);
    expect(r.items[0]!.reasons.map(x => x.code)).toEqual(['HIGH_INTENSITY', 'EMOTION_RECURRENCE', 'INACTIVE']);
  });
  it('limits to 6 distinct patients but reports the total', () => {
    const rows = Array.from({ length: 9 }, (_, i) => row({ patient_id: `p${i}`, display_name: `P${i}`, last_record_at: ago(10 + i) }));
    const r = buildAttention(rows, now);
    expect(r.total).toBe(9);
    expect(new Set(r.items.map(i => i.patientId)).size).toBe(6);
  });
});
