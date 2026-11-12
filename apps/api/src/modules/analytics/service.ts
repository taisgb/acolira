import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { analyticsQuery,type AnalyticsQuery } from './contracts.js';
import { AnalyticsRepository } from './repository.js';
import { calculate,period,resolveRange } from './calculations.js';
import { localWallMs } from '../care/home-focus-rules.js';
import { EntitlementService } from '../entitlements/service.js';
export class AnalyticsService {
 constructor(private readonly repository:AnalyticsRepository,private readonly entitlements:EntitlementService){}
 async get(identity:Identity,patientId:string,query:AnalyticsQuery,advanced:boolean,overview=false){
  authorize('analytics.read',identity);
  const now=Date.now(),parsed=analyticsQuery.parse(query);
  const {patient:timeZone}=await this.repository.timeZones(identity,patientId);
  const range=period(resolveRange(parsed,now,timeZone),advanced,now,timeZone),day=(ms:number)=>new Date(ms).toISOString().slice(0,10);
  await this.entitlements.ensure(identity);
  const result=await this.repository.aggregate(identity,patientId,day(advanced?range.previousFrom:range.from),day(range.to),advanced,false,parsed.emotionId??null,day(range.from),overview,timeZone);
  // Toda a comparação de janelas ocorre no relógio local do paciente.
  const view=calculate(patientId,result.relationshipId,new Date(localWallMs(Date.parse(result.historyFrom),timeZone)).toISOString(),result.groups,range,advanced,localWallMs(now,timeZone),result.premium);
  if("preparation" in view && view.preparation)view.preparation.activities=result.activities;
  return view;
 }
}
