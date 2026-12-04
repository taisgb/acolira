import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

import { DEFAULT_ACTIVITY_TIME_ZONE } from './home-focus-rules.js';
import { ATTENTION_RULES, buildAttention, type AttentionRow } from './attention-rules.js';

/**
 * "Para acompanhar": consulta só dos pacientes vinculados e autorizados (vínculo ACTIVE, janela de histórico,
 * app.can_access_patient). Lê apenas data, emoção e intensidade; nunca notas, texto livre, contexto ou áudio.
 */
export class ProfessionalAttentionRepository {
  constructor(private readonly pool: pg.Pool, private readonly timeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {}

  async overview(identity: Identity) {
    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      const rows = await client.query<AttentionRow>(`
        WITH scoped AS MATERIALIZED (
          SELECT r.patient_id, r.history_access_from, r.started_at, p.display_name,
            COALESCE(care_api.patient_time_zone(r.patient_id), $2::text) AS tz
          FROM app.psychologist_patient_relationships r
          CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
          WHERE r.psychologist_id=$1 AND r.status='ACTIVE' AND app.can_access_patient(r.patient_id)
        ), recs AS (
          SELECT s.patient_id, s.tz, e.occurred_at, e.intensity, em.code, em.name,
            COALESCE(e.local_date, (e.occurred_at AT TIME ZONE $2::text)::date) AS day,
            (now() AT TIME ZONE s.tz)::date AS today
          FROM scoped s
          JOIN app.emotional_records e ON e.patient_id=s.patient_id AND e.deleted_at IS NULL
            AND e.occurred_at >= s.history_access_from
            AND e.occurred_at >= now() - interval '16 days' AND e.occurred_at <= now()
          JOIN app.emotions em ON em.id=e.emotion_id
        ), recurrence AS (
          SELECT patient_id, jsonb_agg(jsonb_build_object('code',code,'name',name,'days',days)) AS items FROM (
            SELECT patient_id, code, name, COUNT(DISTINCT day)::int AS days
            FROM recs WHERE day > today - ${ATTENTION_RULES.recurrenceWindowDays}
            GROUP BY patient_id, code, name HAVING COUNT(DISTINCT day) >= ${ATTENTION_RULES.recurrenceMinimumDays}
          ) q GROUP BY patient_id
        ), high AS (
          SELECT DISTINCT ON (patient_id) patient_id, code, name, intensity, occurred_at,
            COUNT(*) OVER (PARTITION BY patient_id) AS cnt
          FROM recs WHERE intensity >= ${ATTENTION_RULES.highIntensityLevel} AND day > today - ${ATTENTION_RULES.highIntensityWindowDays}
          ORDER BY patient_id, occurred_at DESC
        )
        SELECT s.patient_id, s.display_name, s.tz AS time_zone, s.started_at AS linked_since,
          latest.occurred_at AS last_record_at, rc.items AS recurrences,
          COALESCE(h.cnt,0) AS high_count, h.code AS high_code, h.name AS high_name,
          h.intensity AS high_intensity, h.occurred_at AS high_at
        FROM scoped s
        LEFT JOIN recurrence rc ON rc.patient_id=s.patient_id
        LEFT JOIN high h ON h.patient_id=s.patient_id
        LEFT JOIN LATERAL (
          SELECT x.occurred_at FROM app.emotional_records x
          WHERE x.patient_id=s.patient_id AND x.deleted_at IS NULL
            AND x.occurred_at >= s.history_access_from AND x.occurred_at <= now()
          ORDER BY x.occurred_at DESC, x.id DESC LIMIT 1
        ) latest ON TRUE
      `, [identity.userId, this.timeZone]);
      return buildAttention(rows.rows, Date.now(), this.timeZone);
    }, { repeatableRead: true });
  }
}
