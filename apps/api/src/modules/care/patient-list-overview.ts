import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

export type PatientListOverviewQuery = {
  limit: number;
  offset: number;
  search: string;
  activity: 'ALL' | 'WITH_RECORDS' | 'WITHOUT_RECORDS';
  sort: 'RECENT' | 'NAME' | 'FREQUENCY';
};

type PatientListRow = {
  id: string;
  relationshipId: string;
  displayName: string;
  lastRecordedAt: string | null;
  recordsThisWeek: number;
  records30Days: number;
  dailyCounts: number[];
  topEmotions: { code: string; name: string; count: number }[];
};

/** A psychologist-only, consent-scoped list. Never selects clinical text or private notes. */
export class ProfessionalPatientListRepository {
  constructor(private readonly pool: pg.Pool) {}

  async list(identity: Identity, query: PatientListOverviewQuery) {
    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      // These are code-selected SQL fragments; none includes user-supplied text.
      const order = query.sort === 'NAME'
        ? 'display_name ASC, id ASC'
        : query.sort === 'FREQUENCY'
          ? 'records_this_week DESC, last_record_at DESC NULLS LAST, display_name ASC, id ASC'
          : 'last_record_at DESC NULLS LAST, display_name ASC, id ASC';
      const dailyCounts = Array.from({ length: 7 }, (_, index) => {
        const start = index - 6;
        const end = start + 1;
        return `COUNT(*) FILTER (WHERE e.occurred_at >= (((now() AT TIME ZONE 'UTC')::date + interval '${start} days') AT TIME ZONE 'UTC') AND e.occurred_at < (((now() AT TIME ZONE 'UTC')::date + interval '${end} days') AT TIME ZONE 'UTC'))::int`;
      }).join(', ');
      const result = await client.query<{ total: string; counts_all: string; counts_with: string; counts_without: string; patients: PatientListRow[] }>(`
        WITH authorized AS (
          SELECT r.patient_id, r.id AS relationship_id, r.history_access_from
          FROM app.psychologist_patient_relationships r
          WHERE r.psychologist_id = $1 AND r.status = 'ACTIVE'
            AND app.can_access_patient(r.patient_id)
        ), summaries AS (
          SELECT p.id, p.display_name, r.relationship_id,
            activity.last_record_at, activity.records_this_week,
            activity.records_30_days, activity.daily_counts,
            COALESCE(emotions.top_emotions, '[]'::jsonb) AS top_emotions
          FROM authorized r
          CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
          LEFT JOIN LATERAL (
            SELECT MAX(e.occurred_at) AS last_record_at,
              COUNT(*) FILTER (WHERE e.occurred_at >= now() - interval '7 days')::int AS records_this_week,
              COUNT(*) FILTER (WHERE e.occurred_at >= now() - interval '30 days')::int AS records_30_days,
              ARRAY[${dailyCounts}] AS daily_counts
            FROM app.emotional_records e
            WHERE e.patient_id = r.patient_id AND e.deleted_at IS NULL
              AND e.occurred_at >= r.history_access_from AND e.occurred_at <= now()
          ) activity ON true
          LEFT JOIN LATERAL (
            SELECT jsonb_agg(jsonb_build_object('code', ranked.code, 'name', ranked.name, 'count', ranked.quantity)
              ORDER BY ranked.quantity DESC, ranked.code ASC) AS top_emotions
            FROM (
              SELECT em.code, em.name, COUNT(*)::int AS quantity
              FROM app.emotional_records e
              JOIN app.emotions em ON em.id = e.emotion_id
              WHERE e.patient_id = r.patient_id AND e.deleted_at IS NULL
                AND e.occurred_at >= r.history_access_from
                AND e.occurred_at >= now() - interval '30 days' AND e.occurred_at <= now()
              GROUP BY em.code, em.name
              ORDER BY quantity DESC, em.code ASC LIMIT 3
            ) ranked
          ) emotions ON true
        ), searched AS (
          SELECT * FROM summaries WHERE strpos(lower(display_name), lower($4::text)) > 0
        ), filtered AS (
          SELECT * FROM searched
          WHERE ($5::text = 'ALL'
              OR ($5::text = 'WITH_RECORDS' AND records_30_days > 0)
              OR ($5::text = 'WITHOUT_RECORDS' AND records_30_days = 0))
        ), page AS (
          SELECT row_number() OVER (ORDER BY ${order}) AS position, *
          FROM filtered ORDER BY ${order} LIMIT $2 OFFSET $3
        )
        SELECT (SELECT COUNT(*)::text FROM filtered) AS total,
          (SELECT COUNT(*)::text FROM searched) AS counts_all,
          (SELECT COUNT(*)::text FROM searched WHERE records_30_days > 0) AS counts_with,
          (SELECT COUNT(*)::text FROM searched WHERE records_30_days = 0) AS counts_without,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', id, 'relationshipId', relationship_id, 'displayName', display_name,
            'lastRecordedAt', last_record_at, 'recordsThisWeek', records_this_week,
            'records30Days', records_30_days, 'dailyCounts', daily_counts,
            'topEmotions', top_emotions
          ) ORDER BY position) FROM page), '[]'::jsonb) AS patients
      `, [identity.userId, query.limit, query.offset, query.search, query.activity]);
      const row = result.rows[0];
      return {
        total: Number(row?.total ?? 0),
        counts: { all: Number(row?.counts_all ?? 0), withRecords: Number(row?.counts_with ?? 0), withoutRecords: Number(row?.counts_without ?? 0) },
        patients: (row?.patients ?? []).map(patient => ({
          ...patient,
          lastRecordedAt: patient.lastRecordedAt ? new Date(patient.lastRecordedAt).toISOString() : null,
          recordsThisWeek: Number(patient.recordsThisWeek),
          records30Days: Number(patient.records30Days),
          dailyCounts: patient.dailyCounts.map(Number),
          topEmotions: patient.topEmotions.map(emotion => ({...emotion, count: Number(emotion.count)})),
        })),
      };
    }, { repeatableRead: true });
  }
}
