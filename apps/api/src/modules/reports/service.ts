import type { Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';
import { analyticsQuery,advancedView,basicView,type AnalyticsQuery } from '../analytics/contracts.js';
import { calculate,period } from '../analytics/calculations.js';
import type { AnalyticsRepository } from '../analytics/repository.js';
import type { EntitlementService } from '../entitlements/service.js';
import { renderReport } from './pdf.js';

export class ReportService {
 private active=0;
 constructor(private readonly repository:AnalyticsRepository,private readonly entitlements:EntitlementService){}
 async export(identity:Identity,patientId:string,query:AnalyticsQuery){
  authorize('reports.export',identity);
  const now=Date.now(),range=period(analyticsQuery.parse(query),true,now);
  // Bound simultaneous database work and in-memory rendering per API process.
  if(this.active>=2)throw new AppError('REPORT_CAPACITY_EXCEEDED',429);
  this.active++;
  try {
   await this.entitlements.ensure(identity);
   const data=await this.repository.aggregate(identity,patientId,new Date(range.previousFrom).toISOString(),new Date(range.to).toISOString(),false,true);
   const calculated=calculate(patientId,data.relationshipId,data.historyFrom,data.groups,range,data.advanced,now);
   const view=data.advanced?advancedView.parse(calculated):basicView.parse(calculated);
   return await renderReport(view,new Date(now));
  } finally {this.active--;}
 }
}
