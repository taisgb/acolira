import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { DEFAULT_ACTIVITY_TIME_ZONE } from './home-focus-rules.js';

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
  fullName: string | null;
  lastRecordedAt: string | null;
  recordsThisWeek: number;
  records30Days: number;
  dailyCounts: number[];
  topEmotions: { code: string; name: string; count: number }[];
};

/** A psychologist-only, consent-scoped list. Never selects clinical text or private notes. */
export class ProfessionalPatientListRepository {
  constructor(private readonly pool: pg.Pool, private readonly timeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {}

  /** Direct, permission-scoped lookup; never relies on the first page of patients. */
  async get(identity: Identity, patientId: string) {
    return withIdentity(this.pool, identity, async client => {
      const result = await client.query<{
        id: string; display_name: string; full_name: string | null; relationship_id: string; started_at: Date;
        shared_notes_count: number;
      }>(`
        -- Shared next-session items are counted under the same RLS policy used to read them:
        -- active relationship, professional access and the patient's history window.
        SELECT p.id, p.display_name, care_api.linked_patient_full_name(p.id) AS full_name,
          r.id AS relationship_id, r.started_at,
          (SELECT count(*)::int FROM app.session_items s
            WHERE s.patient_id = r.patient_id AND s.deleted_at IS NULL) AS shared_notes_count
        FROM app.psychologist_patient_relationships r
        CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
        WHERE r.psychologist_id = $1 AND r.patient_id = $2
          AND r.status = 'ACTIVE' AND app.can_access_patient(r.patient_id)
        LIMIT 1
      `, [identity.userId, patientId]);
      const row = result.rows[0];
      return row ? {
        id: row.id,
        relationshipId: row.relationship_id,
        displayName: row.display_name,
        fullName: row.full_name,
        startedAt: row.started_at.toISOString(),
        sharedNotesCount: Number(row.shared_notes_count),
      } : null;
    }, { repeatableRead: true });
  }

  async list(identity: Identity, query: PatientListOverviewQuery) {
    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      // These are code-selected SQL fragments; none includes user-supplied text.
      const order = query.sort === 'NAME'
        ? 'COALESCE(full_name, display_name) ASC, id ASC'
        : query.sort === 'FREQUENCY'
          ? 'records_this_week DESC, last_record_at DESC NULLS LAST, COALESCE(full_name, display_name) ASC, id ASC'
          : 'last_record_at DESC NULLS LAST, COALESCE(full_name, display_name) ASC, id ASC';
      // Dia de cada registro: local_date (fuso gravado na autoria) ou, em registros antigos, o dia no fallback $6.
      // "Hoje" é o do fuso armazenado do paciente (senão o fallback); o fuso não sai no payload.
      const dailyCounts = Array.from({ length: 7 }, (_, index) => {
        const offset = index - 6;
        return `COUNT(*) FILTER (WHERE COALESCE(e.local_date, (e.occurred_at AT TIME ZONE $6::text)::date) = ((now() AT TIME ZONE r.tz)::date + ${offset}))::int`;
      }).join(', ');
      const result = await client.query<{ total: string; counts_all: string; counts_with: string; counts_without: string; patients: PatientListRow[] }>(`
        WITH authorized AS (
          SELECT r.patient_id, r.id AS relationship_id, r.history_access_from,
            COALESCE(care_api.patient_time_zone(r.patient_id), $6::text) AS tz
          FROM app.psychologist_patient_relationships r
          WHERE r.psychologist_id = $1 AND r.status = 'ACTIVE'
            AND app.can_access_patient(r.patient_id)
        ), summaries AS (
          SELECT p.id, p.display_name, care_api.linked_patient_full_name(p.id) AS full_name, r.relationship_id,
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
            OR strpos(lower(COALESCE(full_name, '')), lower($4::text)) > 0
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
            'id', id, 'relationshipId', relationship_id, 'displayName', display_name, 'fullName', full_name,
            'lastRecordedAt', last_record_at, 'recordsThisWeek', records_this_week,
            'records30Days', records_30_days, 'dailyCounts', daily_counts,
            'topEmotions', top_emotions
          ) ORDER BY position) FROM page), '[]'::jsonb) AS patients
      `, [identity.userId, query.limit, query.offset, query.search, query.activity, this.timeZone]);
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
