import { calendarDaysBetween, DEFAULT_ACTIVITY_TIME_ZONE } from './home-focus-rules.js';

/**
 * Regras determinísticas e descritivas de "Para acompanhar". Sem IA, sem texto livre, sem notas.
 * Nada aqui interpreta clinicamente: cada item só afirma um fato contável (dias, quantidade, intensidade oficial).
 */
export const ATTENTION_RULES = {
  inactivityDays: 7,
  recurrenceWindowDays: 14,
  recurrenceMinimumDays: 3,
  highIntensityWindowDays: 7,
  /** Escala oficial 1–5; "alta" = 5 (Muito forte). Decisão registrada em docs/decisions. */
  highIntensityLevel: 5,
  limit: 6,
} as const;

export type AttentionReason =
  | { code: 'NEVER_RECORDED'; linkedDays: number }
  | { code: 'INACTIVE'; daysSince: number; lastRecordAt: string }
  | { code: 'EMOTION_RECURRENCE'; emotionCode: string; emotionName: string; distinctDays: number; windowDays: number }
  | { code: 'HIGH_INTENSITY'; emotionCode: string; emotionName: string; intensity: number; count: number; occurredAt: string; windowDays: number };

export interface AttentionRow {
  patient_id: string;
  display_name: string;
  time_zone: string;
  linked_since: Date;
  last_record_at: Date | null;
  recurrences: Array<{ code: string; name: string; days: number }> | null;
  high_count: string | number;
  high_code: string | null;
  high_name: string | null;
  high_intensity: number | null;
  high_at: Date | null;
}

export interface AttentionItem {
  patientId: string;
  displayName: string;
  reasons: AttentionReason[];
  referenceAt: string | null;
}

const PRIORITY: Record<AttentionReason['code'], number> = { HIGH_INTENSITY: 0, EMOTION_RECURRENCE: 1, INACTIVE: 2, NEVER_RECORDED: 3 };

export function buildAttention(rows: AttentionRow[], nowMs: number, fallbackZone = DEFAULT_ACTIVITY_TIME_ZONE) {
  const items: AttentionItem[] = [];
  for (const row of rows) {
    const zone = row.time_zone || fallbackZone;
    const reasons: AttentionReason[] = [];
    const high = Number(row.high_count);
    if (high > 0 && row.high_at && row.high_code && row.high_name && row.high_intensity) {
      reasons.push({ code: 'HIGH_INTENSITY', emotionCode: row.high_code, emotionName: row.high_name, intensity: row.high_intensity, count: high, occurredAt: row.high_at.toISOString(), windowDays: ATTENTION_RULES.highIntensityWindowDays });
    }
    const top = [...(row.recurrences ?? [])].filter(r => r.days >= ATTENTION_RULES.recurrenceMinimumDays).sort((a, b) => b.days - a.days || a.name.localeCompare(b.name, 'pt-BR'))[0];
    if (top) reasons.push({ code: 'EMOTION_RECURRENCE', emotionCode: top.code, emotionName: top.name, distinctDays: top.days, windowDays: ATTENTION_RULES.recurrenceWindowDays });
    if (row.last_record_at) {
      const daysSince = calendarDaysBetween(row.last_record_at, nowMs, zone);
      if (daysSince >= ATTENTION_RULES.inactivityDays) reasons.push({ code: 'INACTIVE', daysSince, lastRecordAt: row.last_record_at.toISOString() });
    } else {
      const linkedDays = calendarDaysBetween(row.linked_since, nowMs, zone);
      if (linkedDays >= ATTENTION_RULES.inactivityDays) reasons.push({ code: 'NEVER_RECORDED', linkedDays });
    }
    if (!reasons.length) continue;
    reasons.sort((a, b) => PRIORITY[a.code] - PRIORITY[b.code]);
    items.push({ patientId: row.patient_id, displayName: row.display_name, reasons, referenceAt: row.high_at?.toISOString() ?? row.last_record_at?.toISOString() ?? null });
  }
  items.sort((a, b) => PRIORITY[a.reasons[0]!.code] - PRIORITY[b.reasons[0]!.code] || (b.referenceAt ?? '').localeCompare(a.referenceAt ?? '') || a.displayName.localeCompare(b.displayName, 'pt-BR'));
  return { total: items.length, items: items.slice(0, ATTENTION_RULES.limit) };
}
