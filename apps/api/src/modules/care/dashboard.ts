import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { DEFAULT_ACTIVITY_TIME_ZONE } from './home-focus-rules.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

/**
 * A compact, descriptive overview for the authenticated psychologist.
 * All reads are scoped to active relationships, patient consent boundaries,
 * PostgreSQL row-level security, and the request's transaction identity.
 * No clinical free-text or encrypted payloads are selected. Shared session-item
 * metadata can be returned only for patients with active, consent-scoped access.
 */
export class ProfessionalDashboardRepository {
  constructor(private readonly pool: pg.Pool, private readonly fallbackTimeZone: string = DEFAULT_ACTIVITY_TIME_ZONE) {}

  async overview(identity: Identity) {
    return withIdentity(this.pool, identity, async client => {
      await client.query("SET LOCAL statement_timeout='5s'");
      await client.query("SET LOCAL TIME ZONE 'UTC'");
      const scope = `
        FROM app.psychologist_patient_relationships r
        WHERE r.psychologist_id=$1 AND r.status='ACTIVE'
          AND app.can_access_patient(r.patient_id)`;
      const records = `
        FROM app.emotional_records e
        JOIN app.psychologist_patient_relationships r
          ON r.patient_id=e.patient_id AND r.psychologist_id=$1
          AND r.status='ACTIVE' AND e.occurred_at>=r.history_access_from
        WHERE e.deleted_at IS NULL AND app.can_access_patient(e.patient_id)`;
      const patientCount = await client.query<{count: string}>(
        `SELECT COUNT(DISTINCT r.patient_id)::text AS count ${scope}`,
        [identity.userId],
      );
      const invitationCount = await client.query<{count: string}>(
        `SELECT COUNT(*)::text AS count FROM app.invitations
         WHERE psychologist_id=$1 AND status='PENDING' AND expires_at>now()`,
        [identity.userId],
      );
      // "Últimas 24h" avoids mixing server UTC dates with the browser timezone.
      const recordCount24Hours = await client.query<{count: string}>(
        `SELECT COUNT(*)::text AS count ${records}
         AND e.occurred_at >= now()-interval '24 hours' AND e.occurred_at<=now()`,
        [identity.userId],
      );
      // Count distinct active tool versions indicated to active, authorized patients.
      const assignedToolCount = await client.query<{count: string}>(`
        SELECT COUNT(DISTINCT a.tool_version_id)::text AS count
        FROM app.patient_tool_assignments a
        JOIN app.psychologist_patient_relationships r ON r.id=a.relationship_id
        WHERE a.psychologist_id=$1 AND a.status='ACTIVE'
          AND a.available_from<=now()
          AND (a.available_until IS NULL OR a.available_until>now())
          AND r.psychologist_id=$1 AND r.patient_id=a.patient_id
          AND r.status='ACTIVE' AND app.can_access_patient(a.patient_id)`,
        [identity.userId],
      );
      const patientRows = await client.query<{
        id: string; display_name: string; last_record_at: Date | null; records_this_week: string;
      }>(`
        SELECT p.id, p.display_name, activity.last_record_at,
          activity.records_this_week::text
        FROM app.psychologist_patient_relationships r
        CROSS JOIN LATERAL care_api.patient_summary(r.patient_id) p
        LEFT JOIN LATERAL (
          SELECT MAX(e.occurred_at) AS last_record_at,
            COUNT(*) FILTER (WHERE e.occurred_at>=now()-interval '7 days') AS records_this_week
          FROM app.emotional_records e
          WHERE e.patient_id=r.patient_id AND e.deleted_at IS NULL
            AND e.occurred_at>=r.history_access_from
        ) activity ON true
        WHERE r.psychologist_id=$1 AND r.status='ACTIVE'
          AND app.can_access_patient(r.patient_id)
        ORDER BY activity.last_record_at DESC NULLS LAST, r.created_at DESC, r.id DESC
        LIMIT 5`, [identity.userId]);
      // R2: série agregada de vários pacientes no fuso da PSICÓLOGA (armazenado, senão o fallback),
      // sempre com os 30 dias completos (dias sem registro: contagem 0 e média nula).
      const timeZone = (await client.query<{ tz: string }>(
        'SELECT COALESCE(care_api.own_time_zone(), $1::text) AS tz', [this.fallbackTimeZone])).rows[0]!.tz;
      const dailyRows = await client.query<{
        day: string; record_count: string; mean_intensity: number | null;
      }>(`
        WITH days AS (
          SELECT d::date AS day
          FROM generate_series(((now() AT TIME ZONE $2::text)::date - 29)::timestamp,
            (now() AT TIME ZONE $2::text)::date::timestamp, interval '1 day') AS d
        ), agg AS (
          SELECT (e.occurred_at AT TIME ZONE $2::text)::date AS day,
            COUNT(*) AS record_count, AVG(e.intensity)::double precision AS mean_intensity
          ${records}
            AND e.occurred_at >= (((now() AT TIME ZONE $2::text)::date - 29)::timestamp AT TIME ZONE $2::text)
            AND e.occurred_at < (((now() AT TIME ZONE $2::text)::date + 1)::timestamp AT TIME ZONE $2::text)
          GROUP BY 1
        )
        SELECT days.day::text AS day, COALESCE(agg.record_count, 0)::text AS record_count, agg.mean_intensity
        FROM days LEFT JOIN agg USING (day) ORDER BY days.day`, [identity.userId, timeZone]);
      const recentRows = await client.query<{
        id: string; patient_id: string; display_name: string; emotion_name: string; emotion_code: string;
        intensity: number; occurred_at: Date;
      }>(`
        SELECT e.id, e.patient_id, p.display_name,
          em.name AS emotion_name, em.code AS emotion_code, e.intensity, e.occurred_at
        FROM app.emotional_records e
        JOIN app.psychologist_patient_relationships r
          ON r.patient_id=e.patient_id AND r.psychologist_id=$1
          AND r.status='ACTIVE' AND e.occurred_at>=r.history_access_from
        CROSS JOIN LATERAL care_api.patient_summary(e.patient_id) p
        JOIN app.emotions em ON em.id=e.emotion_id
        WHERE e.deleted_at IS NULL AND app.can_access_patient(e.patient_id)
        ORDER BY e.occurred_at DESC, e.id DESC LIMIT 5`, [identity.userId]);
      // Only note metadata, never the text/audio content. The session_items RLS
      // independently checks created_at and authored_at against consent.
      const recentSharedNotes = await client.query<{
        id: string; patient_id: string; display_name: string; type: 'TEXT' | 'AUDIO'; shared_at: Date;
      }>(`
        SELECT s.id, s.patient_id, p.display_name, s.type, s.created_at AS shared_at
        FROM app.session_items s
        JOIN app.psychologist_patient_relationships r
          ON r.patient_id=s.patient_id AND r.psychologist_id=$1
          AND r.status='ACTIVE' AND s.created_at>=r.history_access_from
          AND s.authored_at>=r.history_access_from
        CROSS JOIN LATERAL care_api.patient_summary(s.patient_id) p
        WHERE s.deleted_at IS NULL AND app.can_access_patient(s.patient_id)
        ORDER BY s.created_at DESC, s.id DESC LIMIT 8`, [identity.userId]);
      const noteCount7Days = await client.query<{ count: string }>(`
        SELECT COUNT(DISTINCT s.id)::text AS count
        FROM app.session_items s
        JOIN app.psychologist_patient_relationships r
          ON r.patient_id=s.patient_id AND r.psychologist_id=$1
          AND r.status='ACTIVE' AND s.created_at>=r.history_access_from
          AND s.authored_at>=r.history_access_from
        WHERE s.deleted_at IS NULL AND app.can_access_patient(s.patient_id)
          AND s.created_at>=now()-interval '7 days'`, [identity.userId]);
      const daily = dailyRows.rows.map(row => ({
        date: row.day.slice(0, 10),
        recordCount: Number(row.record_count), meanIntensity: row.mean_intensity,
      }));
      return {
        patientCount: Number(patientCount.rows[0]?.count ?? 0),
        pendingInvitationCount: Number(invitationCount.rows[0]?.count ?? 0),
        recordCount24Hours: Number(recordCount24Hours.rows[0]?.count ?? 0),
        assignedToolCount: Number(assignedToolCount.rows[0]?.count ?? 0),
        recordCount30Days: daily.reduce((sum, day) => sum + day.recordCount, 0),
        noteCount7Days: Number(noteCount7Days.rows[0]?.count ?? 0),
        recentSharedNotes: recentSharedNotes.rows.map(row => ({
          id: row.id, patientId: row.patient_id, patientName: row.display_name,
          type: row.type, sharedAt: row.shared_at.toISOString(),
        })),
        patients: patientRows.rows.map(row => ({
          id: row.id, displayName: row.display_name,
          lastRecordedAt: row.last_record_at?.toISOString() ?? null,
          recordsThisWeek: Number(row.records_this_week),
        })),
        daily,
        timeZone,
        recent: recentRows.rows.map(row => ({
          id: row.id, patientId: row.patient_id, patientName: row.display_name,
          emotionName: row.emotion_name, emotionCode: row.emotion_code, intensity: row.intensity,
          occurredAt: row.occurred_at.toISOString(),
        })),
      };
    }, { repeatableRead: true });
  }
}
