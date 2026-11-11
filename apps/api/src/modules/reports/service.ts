import { reportQuery,type ReportQuery } from './contracts.js';
import type { GoalService } from '../goals/service.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import { advancedView,basicView } from '../analytics/contracts.js';
import { calculate,period } from '../analytics/calculations.js';
import type { AnalyticsRepository } from '../analytics/repository.js';
import type { EntitlementService } from '../entitlements/service.js';
import { renderReport } from './pdf.js';

export class ReportService {
 private active=0;
 constructor(private readonly repository:AnalyticsRepository,private readonly entitlements:EntitlementService,private readonly goals?:GoalService){}
 async export(identity:Identity,patientId:string,query:ReportQuery){
  authorize('reports.export',identity);
  const now=Date.now(),range=period(reportQuery.parse(query),true,now);
  // Bound simultaneous database work and in-memory rendering per API process.
  if(this.active>=2)throw new AppError('REPORT_CAPACITY_EXCEEDED',429);
  this.active++;
  try {
   await this.entitlements.ensure(identity);
   const data=await this.repository.aggregate(identity,patientId,new Date(range.previousFrom).toISOString(),new Date(range.to).toISOString(),false,true,query.emotionId??null,new Date(range.from).toISOString());
   const calculated=calculate(patientId,data.relationshipId,data.historyFrom,data.groups,range,data.premium,now,data.premium);
   if("preparation" in calculated && calculated.preparation)calculated.preparation.activities=data.activities;
   if(query.mode==='SESSION'&&(!data.premium||!data.advanced))throw new AppError('FEATURE_NOT_AVAILABLE',403);
   // Análise avançada de metas exige ADVANCED_REPORTS e CARE_GOALS; sem a segunda, o PDF omite metas em vez de falhar.
   const goals=data.premium&&this.goals&&await this.entitlements.hasFeature(identity,'CARE_GOALS')?await this.goals.list(identity,patientId):[];
   const view=data.premium?advancedView.parse(calculated):basicView.parse(calculated);
   return await renderReport(view,new Date(now),{mode:query.mode??'FULL',goals,...(data.patientName?{patientName:data.patientName}:{}),...(data.professionalName?{professionalName:data.professionalName}:{})});
  } finally {this.active--;}
 }
}
