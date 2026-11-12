import type pg from 'pg';
import type { Identity } from '../../security/authentication.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';

/**
 * Somente métricas operacionais dos pacientes com vínculo ativo.
 * Metas: função SECURITY DEFINER audita e aplica autorização + CARE_GOALS (indicador básico; não depende de ADVANCED_REPORTS).
 * Ferramentas: SELECT sob RLS, sem acessar respostas ou conteúdo criptografado.
 */
type GoalRow = {patientId:string;activeGoals:number;proposedGoals:number;completedGoals:number;observations7Days:number};
type AssignmentRow = {patient_id:string; active_assignments:string};
type SessionRow = {patient_id:string; in_progress:string; completed_7_days:string};

export class ProfessionalCareOverviewRepository {
  constructor(private readonly pool:pg.Pool) {}

  async overview(identity:Identity) {
    return withIdentity(this.pool,identity,async client=>{
      await client.query("SET LOCAL statement_timeout='5s'");
      const access = await client.query<{enabled:boolean}>(
        "SELECT billing_api.has_feature($1,'CARE_GOALS') AS enabled",[identity.userId]);
      const goalsAvailable=access.rows[0]?.enabled===true;
      const goalResponse=await client.query<{result:GoalRow[]}>(
        'SELECT care_api.professional_goal_overview() AS result');
      const assignments=await client.query<AssignmentRow>(`
        SELECT a.patient_id,COUNT(*)::text AS active_assignments
        FROM app.patient_tool_assignments a
        JOIN app.psychologist_patient_relationships r ON r.id=a.relationship_id
        WHERE a.psychologist_id=$1 AND r.psychologist_id=$1
          AND r.patient_id=a.patient_id AND r.status='ACTIVE'
          AND a.status='ACTIVE' AND a.available_from<=now()
          AND (a.available_until IS NULL OR a.available_until>now())
          AND a.created_at>=r.history_access_from
          AND app.can_access_patient(a.patient_id)
        GROUP BY a.patient_id`,[identity.userId]);
      const sessions=await client.query<SessionRow>(`
        SELECT s.patient_id,
          COUNT(*) FILTER(WHERE s.status='IN_PROGRESS')::text AS in_progress,
          COUNT(*) FILTER(WHERE s.status='COMPLETED'
            AND s.completed_at>=now()-interval '7 days')::text AS completed_7_days
        FROM app.tool_sessions s
        JOIN app.psychologist_patient_relationships r
          ON r.patient_id=s.patient_id AND r.psychologist_id=$1 AND r.status='ACTIVE'
        WHERE s.started_at>=r.history_access_from
          AND app.can_access_patient(s.patient_id)
        GROUP BY s.patient_id`,[identity.userId]);

      const byPatient=new Map<string,{
        patientId:string;activeGoals:number;proposedGoals:number;completedGoals:number;
        observations7Days:number;activeAssignments:number;inProgressSessions:number;completedSessions7Days:number;
      }>();
      const entry=(id:string)=>{
        let row=byPatient.get(id);
        if(!row){row={patientId:id,activeGoals:0,proposedGoals:0,completedGoals:0,observations7Days:0,activeAssignments:0,inProgressSessions:0,completedSessions7Days:0};byPatient.set(id,row);}
        return row;
      };
      for(const row of goalResponse.rows[0]?.result??[]){
        const item=entry(row.patientId);
        item.activeGoals=row.activeGoals;item.proposedGoals=row.proposedGoals;
        item.completedGoals=row.completedGoals;item.observations7Days=row.observations7Days;
      }
      for(const row of assignments.rows)entry(row.patient_id).activeAssignments=Number(row.active_assignments);
      for(const row of sessions.rows){const item=entry(row.patient_id);item.inProgressSessions=Number(row.in_progress);item.completedSessions7Days=Number(row.completed_7_days);}
      const patients=[...byPatient.values()].sort((a,b)=>a.patientId.localeCompare(b.patientId));
      const sum=(field:keyof typeof patients[number])=>patients.reduce((total,row)=>total+Number(row[field]),0);
      return {goalsAvailable,totals:{activeGoals:sum('activeGoals'),proposedGoals:sum('proposedGoals'),
        observations7Days:sum('observations7Days'),activeAssignments:sum('activeAssignments'),
        inProgressSessions:sum('inProgressSessions'),completedSessions7Days:sum('completedSessions7Days')},patients};
    },{repeatableRead:true});
  }
}
