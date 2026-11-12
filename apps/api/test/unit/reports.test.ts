import { afterEach,describe,it,expect,vi } from 'vitest';
import pg from 'pg';
import { renderReport } from '../../src/modules/reports/pdf.js';
import { ReportService } from '../../src/modules/reports/service.js';
import { AnalyticsRepository } from '../../src/modules/analytics/repository.js';
import { EntitlementService } from '../../src/modules/entitlements/service.js';
import { calculate,period } from '../../src/modules/analytics/calculations.js';
import { advancedView,basicView } from '../../src/modules/analytics/contracts.js';
import taxonomy from '../fixtures/official-emotions.json' with {type:'json'};
const patient='01996c00-0000-7000-8000-000000000111',relationship='01996c00-0000-7000-8000-000000000112';
const range=period({from:'2020-01-01',to:'2020-03-31'},true),now=Date.parse('2026-09-24T00:00:00Z');
afterEach(()=>vi.restoreAllMocks());
describe('bounded PDF generation',()=>{
 it.each([false,true])('produces complete PDF for an empty report (advanced=%s)',async advanced=>{
  const calculated=calculate(patient,relationship,'2019-01-01T00:00:00Z',[],range,advanced,now);
  const pdf=await renderReport(advanced?advancedView.parse(calculated):basicView.parse(calculated),new Date(now));
  expect(pdf.subarray(0,5).toString()).toBe('%PDF-');expect(pdf.subarray(-6).toString()).toBe('%%EOF\n');expect(pdf.length).toBeLessThan(2*1024*1024);
  // A footer must not create one extra blank page per content page.
  expect((pdf.toString('latin1').match(/\/Type \/Page\b/g)??[]).length).toBeLessThanOrEqual(6);
 });
 it('paginates an aggregated 90-day report with the complete official emotion fixture',async()=>{
  // The new PDF groups variations under their primary emotions; it no longer
  // prints a separate row for every variation, so four pages are not required.
  const groups=taxonomy.flatMap(e=>e.variants.map(v=>({day:'2020-01-01',emotionId:e.id,emotionVariantId:v.id,code:e.code,name:e.name,variantCode:v.code,variantName:v.name,valence:e.valence as 'POSITIVE'|'NEGATIVE',count:1,sum:3,sumSquares:9,lastAt:'2020-01-01T00:00:00Z'})));
  const view=advancedView.parse(calculate(patient,relationship,'2019-01-01T00:00:00Z',groups,range,true,now));
  expect(view.summary.recordCount).toBe(groups.length);
  expect(view.summary.frequencies).toHaveLength(taxonomy.length);
  const pdf=await renderReport(view,new Date(now));
  expect(pdf.subarray(0,5).toString()).toBe('%PDF-');
  expect(pdf.subarray(-6).toString()).toBe('%%EOF\n');
  expect(pdf.length).toBeLessThan(2*1024*1024);
  const pageCount=(pdf.toString('latin1').match(/\/Type \/Page\b/g)??[]).length;
  expect(pageCount).toBeGreaterThan(1);
  expect(pageCount).toBeLessThanOrEqual(10);
 });
 it('bounds concurrent exports and releases capacity after failures',async()=>{
  const pool=new pg.Pool(),repository=new AnalyticsRepository(pool),entitlements=new EntitlementService(pool,{TRIAL_DAYS:30,TRIAL_PATIENT_LIMIT:4});
  let release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
  vi.spyOn(entitlements,'ensure').mockImplementation(()=>gate);
  vi.spyOn(repository,'timeZones').mockResolvedValue({patient:'America/Sao_Paulo',professional:'America/Sao_Paulo'});
  const aggregate=vi.spyOn(repository,'aggregate').mockRejectedValue(new Error('test failure'));
  const service=new ReportService(repository,entitlements),identity={userId:patient,role:'PSYCHOLOGIST' as const},query={from:'2020-01-01',to:'2020-01-02'};
  const a=service.export(identity,patient,query),b=service.export(identity,patient,query);
  const pending=Promise.allSettled([a,b]);
  await expect(service.export(identity,patient,query)).rejects.toMatchObject({code:'REPORT_CAPACITY_EXCEEDED',statusCode:429});
  release();await pending;await expect(service.export(identity,patient,query)).rejects.toThrow('test failure');expect(aggregate).toHaveBeenCalledTimes(3);await pool.end();
 });
});
