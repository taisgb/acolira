import { describe,it,expect } from 'vitest';
import { calculate,period,summarize,deviation,taxonomySummary,intensityDistribution,DAY } from '../../src/modules/analytics/calculations.js';
import { advancedView } from '../../src/modules/analytics/contracts.js';
import type { AggregateGroup } from '../../src/modules/analytics/repository.js';
const patient='01996c00-0000-7000-8000-000000000111',relationship='01996c00-0000-7000-8000-000000000112',emotion='01996c00-0000-7000-8000-000000000005';
const g=(day:string,count:number,sum:number,sumSquares:number):AggregateGroup=>({day,count,sum,sumSquares,emotionId:emotion,emotionVariantId:null,variantCode:null,variantName:null,valence:'NEGATIVE',code:'ANXIETY',name:'Ansiedade',lastAt:day+'T12:00:00Z'});
const query={from:'2020-01-11',to:'2020-01-21'},now=Date.parse('2020-02-01T00:00:00Z');
describe('deterministic descriptive analytics',()=>{
 it('calculates per-emotion medians and ranges from authorized intensity counts, not from averages',()=>{
  const records=[{...g('2020-01-11',3,10,42),intensityCounts:[1,0,0,1,1]},{...g('2020-01-12',2,5,13),intensityCounts:[0,1,1,0,0]}];
  const stats=intensityDistribution(records);
  expect(stats).toEqual({medianIntensity:3,minIntensity:1,maxIntensity:5});
  const result=summarize(records);
  expect(result.frequencies[0]).toMatchObject({count:5,medianIntensity:3,minIntensity:1,maxIntensity:5});
  expect(intensityDistribution([])).toEqual({medianIntensity:null,minIntensity:null,maxIntensity:null});
  // Never estimate medians from grouped means if the histogram is missing.
  expect(intensityDistribution([g('2020-01-11',2,6,20)]).medianIntensity).toBeNull();
 });
 it('uses all records as denominator and keeps records without a variant explicit',()=>{
  const variant='01996c00-0000-7000-8000-000000001600';
  const selected={...g('2020-01-11',2,6,20),emotionVariantId:variant,variantCode:'WORRY',variantName:'Preocupação'};
  const result=taxonomySummary([selected,g('2020-01-12',1,5,25)]);
  expect(result).toMatchObject({dataStatus:'HAS_RECORDS',recordCount:3,withoutVariantCount:1});
  expect(result.variantFrequencies).toHaveLength(1);expect(result.variantFrequencies[0]).toMatchObject({recordCount:2,percentageOfRecords:66.6667,percentageWithinEmotion:66.6667,meanIntensity:3});
  expect(result.valenceDistribution).toEqual([{valence:'POSITIVE',recordCount:0,percentage:0,meanIntensity:null},{valence:'NEGATIVE',recordCount:3,percentage:100,meanIntensity:3.6667},{valence:'UNCLASSIFIED',recordCount:0,percentage:0,meanIntensity:null}]);
 });
 it('does not merge identical variant codes belonging to different emotion IDs',()=>{
  const first={...g('2020-01-11',1,2,4),emotionVariantId:'01996c00-0000-7000-8000-000000001701',variantCode:'DISAPPOINTMENT',variantName:'Decepção'};
  const second={...g('2020-01-11',1,4,16),emotionId:'01996c00-0000-7000-8000-000000000007',emotionVariantId:'01996c00-0000-7000-8000-000000002000',variantCode:'DISAPPOINTMENT',variantName:'Desapontamento'};
  const result=taxonomySummary([first,second]);expect(result.variantFrequencies).toHaveLength(2);
  expect(result.variantFrequencies.map(v=>v.percentageWithinEmotion)).toEqual([100,100]);expect(result.variantFrequencies.map(v=>v.percentageOfRecords)).toEqual([50,50]);
  expect(taxonomySummary([second,first])).toEqual(result);
 });
 it('keeps unknown classification distinct from no selected variant and missing data',()=>{
  const empty=taxonomySummary([]);expect(empty.dataStatus).toBe('INSUFFICIENT_DATA');expect(empty.variantFrequencies).toEqual([]);expect(empty.valenceDistribution.every(v=>v.percentage===null&&v.meanIntensity===null)).toBe(true);
  const unknown=taxonomySummary([{...g('2020-01-11',2,6,20),code:null,valence:null,emotionVariantId:'01996c00-0000-7000-8000-000000001600'}]);
  expect(unknown).toMatchObject({dataStatus:'PARTIAL_CLASSIFICATION',recordCount:2,withoutVariantCount:0});expect(unknown.variantFrequencies[0]?.code).toBeNull();expect(unknown.valenceDistribution[2]).toMatchObject({recordCount:2,percentage:100,meanIntensity:3});
 });
 it('does not add premium taxonomy breakdown to the basic view',()=>{
  expect(calculate(patient,relationship,'2019-01-01T00:00:00Z',[g('2020-01-11',1,3,9)],period(query,false,now),false,now)).not.toHaveProperty('taxonomy');
 });
 it('uses record-weighted mean, population deviation and explicit equal-window deltas',()=>{
  const groups=[g('2020-01-01',2,6,20),g('2020-01-11',2,4,10),g('2020-01-12',1,5,25)];
  const view=advancedView.parse(calculate(patient,relationship,'2020-01-01T00:00:00Z',groups,period(query,true,now),true,now));
  expect(view.summary.meanIntensity).toBe(3);expect(view.summary.recordCount).toBe(3);expect(view.variability.intensityStandardDeviation).toBe(1.633);
  expect(view.comparison).toMatchObject({status:'COMPARABLE',recordCountDelta:1,meanIntensityDelta:0});expect(view.anxiety.percentage).toBe(100);
  expect(view.daily.find(d=>d.date==='2020-01-13')).toMatchObject({recordCount:0,meanIntensity:null});
  expect(calculate(patient,relationship,'2020-01-01T00:00:00Z',groups,period(query,true,now),true,now)).toEqual(view);
 });
 it('keeps missing records distinct from zero intensity and suppresses unsupported comparisons',()=>{
  expect(summarize([])).toMatchObject({dataStatus:'INSUFFICIENT_DATA',recordCount:0,meanIntensity:null});expect(deviation([])).toBeNull();expect(deviation([g('2020-01-11',1,4,16)])).toBeNull();
  const view=advancedView.parse(calculate(patient,relationship,'2020-01-01T00:00:00Z',[],period(query,true,now),true,now));
  expect(view.comparison.status).toBe('INSUFFICIENT_DATA');expect(view.comparison.meanIntensityDelta).toBeNull();expect(view.anxiety.percentage).toBeNull();expect(view.variability.status).toBe('INSUFFICIENT_DATA');
 });
 it('labels incomplete shared history and does not compare unequal visibility',()=>{
  const view=advancedView.parse(calculate(patient,relationship,'2020-01-12T12:00:00Z',[g('2020-01-13',2,4,8)],period(query,true,now),true,now));
  expect(view.window.historyComplete).toBe(false);expect(view.daily[0]?.coverage).toBe('OUTSIDE_SHARED_HISTORY');expect(view.daily[1]?.coverage).toBe('PARTIAL_HISTORY');expect(view.comparison.status).toBe('PARTIAL_HISTORY');expect(view.comparison.emotionShareChanges).toEqual([]);
 });
 it('uses UTC half-open dates and marks the ongoing day without completing comparisons',()=>{
  const current=Date.parse('2020-01-20T12:00:00Z');const p=period(query,true,current);expect(p.days).toBe(10);expect(p.previousFrom).toBe(Date.parse('2020-01-01T00:00:00Z'));
  const view=advancedView.parse(calculate(patient,relationship,'2019-01-01T00:00:00Z',[g('2020-01-01',2,4,8),g('2020-01-11',2,4,8)],p,true,current));expect(view.daily.at(-1)?.coverage).toBe('IN_PROGRESS');expect(view.comparison.status).toBe('INCOMPLETE_PERIOD');
 });
 it('bounds intervals to 366 days and rejects reversal, future windows and pre-epoch ranges',()=>{
  for(const q of [{from:'2020-01-21',to:'2020-01-11'},{from:'2020-01-11',to:'2020-01-11'},{from:'2019-01-01',to:'2020-01-11'},{from:'2020-01-11',to:'2021-01-12'},{from:'1969-01-01',to:'1969-01-02'}])expect(()=>period(q,true,now)).toThrow();
  expect(period({from:'2020-01-01',to:'2020-03-31'},false,now+100*DAY).days).toBe(90);
  expect(period({from:'2020-01-01',to:'2021-01-01'},false,Date.parse('2021-02-01T00:00:00Z')).days).toBe(366);
  expect(period({from:'2026-01-14',to:'2026-10-14'},true,Date.parse('2026-10-14T16:00:00Z')).days).toBe(273);
  expect(()=>period({from:'2020-01-01',to:'2021-01-02'},false,Date.parse('2021-02-01T00:00:00Z'))).toThrow();
 });
 it('retains totals for unknown catalog labels without asserting an anxiety percentage',()=>{
  const view=advancedView.parse(calculate(patient,relationship,'2019-01-01T00:00:00Z',[{...g('2020-01-11',2,6,20),code:null,name:null}],period(query,true,now),true,now));
  expect(view.summary.recordCount).toBe(2);expect(view.anxiety).toMatchObject({dataStatus:'PARTIAL_CLASSIFICATION',unclassifiedRecords:2,percentage:null});
 });
});
