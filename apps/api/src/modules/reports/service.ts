import { reportQuery,type ReportQuery } from './contracts.js';
import type { GoalService } from '../goals/service.js';
import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import { advancedView,basicView } from '../analytics/contracts.js';
import { calculate,period,resolveRange } from '../analytics/calculations.js';
import type { AnalyticsRepository } from '../analytics/repository.js';
import type { EntitlementService } from '../entitlements/service.js';
import { localWallMs } from '../care/home-focus-rules.js';
import { renderReport } from './pdf.js';

export class ReportService {
 private active=0;
 constructor(private readonly repository:AnalyticsRepository,private readonly entitlements:EntitlementService,private readonly goals?:GoalService){}
 async export(identity:Identity,patientId:string,query:ReportQuery){
  authorize('reports.export',identity);
  const now=Date.now(),parsed=reportQuery.parse(query);
  // Bound simultaneous database work and in-memory rendering per API process.
  if(this.active>=2)throw new AppError('REPORT_CAPACITY_EXCEEDED',429);
  this.active++;
  try {
   await this.entitlements.ensure(identity);
   const {patient:timeZone,professional:professionalTimeZone}=await this.repository.timeZones(identity,patientId);
   const range=period(resolveRange(parsed,now,timeZone),true,now,timeZone),day=(ms:number)=>new Date(ms).toISOString().slice(0,10);
   const data=await this.repository.aggregate(identity,patientId,day(range.previousFrom),day(range.to),false,true,parsed.emotionId??null,day(range.from),false,timeZone);
   // R1: seções do paciente no relógio local dele (nome do fuso nunca vai ao PDF); R2: emissão no fuso da psicóloga.
   const calculated=calculate(patientId,data.relationshipId,new Date(localWallMs(Date.parse(data.historyFrom),timeZone)).toISOString(),data.groups,range,data.premium,localWallMs(now,timeZone),data.premium);
   if("preparation" in calculated && calculated.preparation)calculated.preparation.activities=data.activities;
   if(parsed.mode==='SESSION'&&(!data.premium||!data.advanced))throw new AppError('FEATURE_NOT_AVAILABLE',403);
   // Análise avançada de metas exige ADVANCED_REPORTS e CARE_GOALS; sem a segunda, o PDF omite metas em vez de falhar.
   const goals=data.premium&&this.goals&&await this.entitlements.hasFeature(identity,'CARE_GOALS')?await this.goals.list(identity,patientId):[];
   const view=data.premium?advancedView.parse(calculated):basicView.parse(calculated);
   return await renderReport(view,new Date(now),{mode:parsed.mode??'FULL',goals,patientTimeZone:timeZone,emissionTimeZone:professionalTimeZone,...(data.patientName?{patientName:data.patientName}:{}),...(data.professionalName?{professionalName:data.professionalName}:{})});
  } finally {this.active--;}
 }
}
