import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

import { DEFAULT_ACTIVITY_TIME_ZONE, startOfLocalDayMs, summarizeFocus, type HomeFocusMode, type HomeFocusRow } from './home-focus-rules.js';

/**
 * Descriptive, consent-scoped indicators. A complete day is a calendar day in the activity time zone (see DEFAULT_ACTIVITY_TIME_ZONE);
 * the unfinished current day is excluded from both comparison windows.
 * The repository never reads notes, free text, context or decrypted content.
 */
export class ProfessionalHomeFocusRepository {
  constructor(private readonly pool: pg.Pool, private readonly timeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {}

  async overview(identity: Identity, mode: HomeFocusMode, goalsAvailable: boolean) {
    if (mode === 'BASIC') return summarizeFocus([],mode,goalsAvailable,0);

    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      const rows = await client.query<HomeFocusRow>(`
        WITH scoped AS MATERIALIZED (
          SELECT r.patient_id, r.started_at, r.history_access_from,
            p.display_name
          FROM app.psychologist_patient_relationships r
          CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
          WHERE r.psychologist_id=$1 AND r.status='ACTIVE'
            AND app.can_access_patient(r.patient_id)
        )
        SELECT s.patient_id, s.display_name, s.started_at,
          s.history_access_from, latest.occurred_at AS last_record_at,
          COUNT(DISTINCT (e.occurred_at AT TIME ZONE $2::text)::date)
            FILTER (WHERE e.occurred_at >= ((now() AT TIME ZONE $2::text)::date - 28) AT TIME ZONE $2::text
              AND e.occurred_at < ((now() AT TIME ZONE $2::text)::date - 14) AT TIME ZONE $2::text)::text AS previous_days,
          COUNT(DISTINCT (e.occurred_at AT TIME ZONE $2::text)::date)
            FILTER (WHERE e.occurred_at >= ((now() AT TIME ZONE $2::text)::date - 14) AT TIME ZONE $2::text
              AND e.occurred_at < ((now() AT TIME ZONE $2::text)::date AT TIME ZONE $2::text))::text AS current_days,
          COUNT(DISTINCT (e.occurred_at AT TIME ZONE $2::text)::date)
            FILTER (WHERE e.occurred_at >= ((now() AT TIME ZONE $2::text)::date - 7) AT TIME ZONE $2::text
              AND e.occurred_at < ((now() AT TIME ZONE $2::text)::date AT TIME ZONE $2::text))::text AS last_seven_days
        FROM scoped s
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
        LEFT JOIN app.emotional_records e ON e.patient_id=s.patient_id
          AND e.deleted_at IS NULL
          AND e.occurred_at >= s.history_access_from
          AND e.occurred_at >= ((now() AT TIME ZONE $2::text)::date - 28) AT TIME ZONE $2::text
          AND e.occurred_at < ((now() AT TIME ZONE $2::text)::date AT TIME ZONE $2::text)
        GROUP BY s.patient_id, s.display_name, s.started_at, s.history_access_from, latest.occurred_at
        ORDER BY s.display_name, s.patient_id
      `, [identity.userId, this.timeZone]);
      // Fixed local-calendar-day windows; do not compare the unfinished current day.
      const todayStart=startOfLocalDayMs(Date.now(),this.timeZone);
      return summarizeFocus(rows.rows,mode,goalsAvailable,todayStart,this.timeZone);
    }, { repeatableRead: true });
  }
}
