import { describe,it,expect } from 'vitest';
import { calculate,period } from '../../src/modules/analytics/calculations.js';
import { advancedView,basicView } from '../../src/modules/analytics/contracts.js';
import type { AggregateGroup } from '../../src/modules/analytics/repository.js';
const patient='01996c00-0000-7000-8000-000000000111',relationship='01996c00-0000-7000-8000-000000000112',emotion='01996c00-0000-7000-8000-000000000005';
const now=Date.parse('2020-02-01T00:00:00Z'),range=period({from:'2020-01-11',to:'2020-01-18'},true,now);
const group=(day:string,count=2,intensity=3):AggregateGroup=>({day,hour:12,contextTags:['WORK','SLEEP'],count,sum:count*intensity,sumSquares:count*intensity**2,emotionId:emotion,emotionVariantId:null,variantCode:null,variantName:null,valence:'NEGATIVE',code:'ANXIETY',name:'Ansiedade',lastAt:day+'T12:00:00Z'});
const groups=[group('2020-01-11'),group('2020-01-12'),group('2020-01-13'),group('2020-01-04')];
function view(history='2019-01-01T00:00:00Z',premium=true){return advancedView.parse(calculate(patient,relationship,history,groups,range,true,now,premium));}
describe('expanded descriptive analytics',()=>{
 it('uses complete accessible days as coverage denominator and preserves missing values',()=>{const v=view('2020-01-12T12:00:00Z');expect(v.quality).toMatchObject({completeAccessibleDays:5,daysWithRecords:1,coveragePercentage:20,partialDays:2,sufficientForPatterns:false});expect(v.daily.find(d=>d.date==='2020-01-14')?.meanIntensity).toBeNull();});
 it('provides separate per-emotion timelines without replacing missing days by zeros',()=>{const v=view();expect(v.timeline[0]?.days).toHaveLength(7);expect(v.timeline[0]?.days[3]?.meanIntensity).toBeNull();expect(v.timeline[0]?.meanIntensity).toBe(3);});
 it('uses exclusive end boundaries and counts exactly one temporal cell per record',()=>{const v=advancedView.parse(calculate(patient,relationship,'2019-01-01T00:00:00Z',[...groups,group('2020-01-18')],range,true,now,true));expect(v.patterns.heatmap.reduce((n,c)=>n+c.recordCount,0)).toBe(6);expect(v.patterns.heatmap).toHaveLength(168);});
 it('requires product thresholds for insights and recurrence, with reproducible evidence',()=>{const v=view();expect(v.insights[0]).toMatchObject({rule:'descriptive-v1:frequency',sampleSize:6,days:3});expect(v.patterns.recurrences[0]).toMatchObject({recordCount:6,daysWithRecords:3});expect(view()).toEqual(v);});
 it('does not expose context categories or preparation on the professional plan',()=>{const v=view(undefined,false);expect(v.contexts).toBeNull();expect(v.preparation).toBeNull();expect(v.contextCoverage).toBeNull();});
 it('does not double count totals for records with several categories',()=>{const v=view();expect(v.summary.recordCount).toBe(6);expect(v.contextCoverage?.recordsWithSharedTags).toBe(6);expect(v.contexts?.map(c=>c.recordCount)).toEqual([6,6]);expect(v.contexts?.every(c=>c.status==='AVAILABLE')).toBe(true);});
 it('does not display insights based on only partial or ongoing days',()=>{const v=view('2020-01-13T01:00:00Z');expect(v.insights).toEqual([]);expect(v.patterns.status).toBe('INSUFFICIENT_DATA');});
 it('keeps premium fields out of basic analytics',()=>{const v=basicView.parse(calculate(patient,relationship,'2019-01-01T00:00:00Z',groups,range,false,now,true));expect(v).not.toHaveProperty('patterns');expect(v).not.toHaveProperty('contexts');expect(v.quality.coveragePercentage).toBe(42.8571);});
});
