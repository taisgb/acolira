import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

import { DEFAULT_ACTIVITY_TIME_ZONE, startOfLocalDayMs, summarizeFocus, type HomeFocusMode, type HomeFocusRow } from './home-focus-rules.js';

/**
 * Descriptive, consent-scoped indicators. A complete day is a calendar day in each patient's own time zone (stored, else the
 * ACTIVITY_TIME_ZONE fallback; see home-focus-rules.ts); the unfinished current day is excluded from both comparison windows.
 * The repository never reads notes, free text, context or decrypted content.
 */
export class ProfessionalHomeFocusRepository {
  constructor(private readonly pool: pg.Pool, private readonly timeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {}

  async overview(identity: Identity, mode: HomeFocusMode, goalsAvailable: boolean) {
    if (mode === 'BASIC') return summarizeFocus([],mode,goalsAvailable,0);

    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      // Cada paciente tem o próprio "hoje" (fuso armazenado, senão o fallback $2). O dia de um registro é
      // COALESCE(local_date, dia no fallback): registros antigos (local_date nulo) seguem no fallback e nunca são reinterpretados.
      // O fuso do paciente é usado só no cálculo; não sai no payload.
      const rows = await client.query<HomeFocusRow>(`
        WITH scoped AS MATERIALIZED (
          SELECT r.patient_id, r.started_at, r.history_access_from,
            p.display_name,
            COALESCE(care_api.patient_time_zone(r.patient_id), $2::text) AS tz
          FROM app.psychologist_patient_relationships r
          CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
          WHERE r.psychologist_id=$1 AND r.status='ACTIVE'
            AND app.can_access_patient(r.patient_id)
        ), days AS (
          SELECT s.patient_id, (now() AT TIME ZONE s.tz)::date AS today
          FROM scoped s
        ), activity AS (
          SELECT d.patient_id,
            COUNT(DISTINCT e.day) FILTER (WHERE e.day >= d.today - 28 AND e.day < d.today - 14)::text AS previous_days,
            COUNT(DISTINCT e.day) FILTER (WHERE e.day >= d.today - 14 AND e.day < d.today)::text AS current_days,
            COUNT(DISTINCT e.day) FILTER (WHERE e.day >= d.today - 7 AND e.day < d.today)::text AS last_seven_days,
            COALESCE(bool_or(e.day >= d.today), false) AS has_record_today
          FROM days d
          JOIN scoped s ON s.patient_id=d.patient_id
          JOIN LATERAL (
            SELECT COALESCE(x.local_date, (x.occurred_at AT TIME ZONE $2::text)::date) AS day
            FROM app.emotional_records x
            WHERE x.patient_id=d.patient_id AND x.deleted_at IS NULL
              AND x.occurred_at >= s.history_access_from
              AND x.occurred_at >= now() - interval '32 days' AND x.occurred_at <= now()
          ) e ON TRUE
          GROUP BY d.patient_id
        )
        SELECT s.patient_id, s.display_name, s.started_at, s.tz AS time_zone,
          s.history_access_from, latest.occurred_at AS last_record_at,
          COALESCE(a.previous_days,'0') AS previous_days,
          COALESCE(a.current_days,'0') AS current_days,
          COALESCE(a.last_seven_days,'0') AS last_seven_days,
          COALESCE(a.has_record_today,false) AS has_record_today
        FROM scoped s
        LEFT JOIN activity a ON a.patient_id=s.patient_id
        LEFT JOIN LATERAL (
          SELECT recent.occurred_at
          FROM app.emotional_records recent
          WHERE recent.patient_id = s.patient_id
            AND recent.deleted_at IS NULL
            AND recent.occurred_at >= s.history_access_from
            AND recent.occurred_at <= now()
          ORDER BY recent.occurred_at DESC, recent.id DESC
          LIMIT 1
        ) latest ON TRUE
        ORDER BY s.display_name, s.patient_id
      `, [identity.userId, this.timeZone]);
      const nowMs = Date.now();
      return summarizeFocus(rows.rows,mode,goalsAvailable,startOfLocalDayMs(nowMs,this.timeZone),this.timeZone,nowMs);
    }, { repeatableRead: true });
  }
}
