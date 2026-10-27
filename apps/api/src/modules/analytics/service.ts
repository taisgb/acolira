import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { analyticsQuery,type AnalyticsQuery } from './contracts.js';
import { AnalyticsRepository } from './repository.js';
import { calculate,period } from './calculations.js';
import { EntitlementService } from '../entitlements/service.js';
export class AnalyticsService {
 constructor(private readonly repository:AnalyticsRepository,private readonly entitlements:EntitlementService){}
 async get(identity:Identity,patientId:string,query:AnalyticsQuery,advanced:boolean,overview=false){
  authorize('analytics.read',identity);
  const now=Date.now(),range=period(analyticsQuery.parse(query),advanced,now);
  await this.entitlements.ensure(identity);
  const result=await this.repository.aggregate(identity,patientId,new Date(advanced?range.previousFrom:range.from).toISOString(),new Date(range.to).toISOString(),advanced,false,query.emotionId??null,new Date(range.from).toISOString(),overview);
  const view=calculate(patientId,result.relationshipId,result.historyFrom,result.groups,range,advanced,now,result.premium);
  if("preparation" in view && view.preparation)view.preparation.activities=result.activities;
  return view;
 }
}
