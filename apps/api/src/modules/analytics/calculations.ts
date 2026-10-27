import { enrich, quality } from './enrichment.js';
import { AppError } from '../../shared/errors.js';
import type { AnalyticsQuery } from './contracts.js';
import type { AggregateGroup } from './repository.js';
// Keep a bounded query window: a full calendar year can include a leap day.
export const MAX_ANALYTICS_DAYS=366;
export const DAY=86400000;
const round=(n:number)=>Math.round((n+Number.EPSILON)*10000)/10000;
export function period(query:AnalyticsQuery,advanced:boolean,now=Date.now()){
 const from=Date.parse(query.from+'T00:00:00.000Z'),to=Date.parse(query.to+'T00:00:00.000Z');
 const days=(to-from)/DAY,previousFrom=from-(to-from),tomorrow=Math.floor(now/DAY)*DAY+DAY;
 if(!Number.isFinite(from)||!Number.isFinite(to)||from<0||!Number.isInteger(days)||days<1||days>MAX_ANALYTICS_DAYS||to>tomorrow||(advanced&&previousFrom<0))throw new AppError('VALIDATION_ERROR',400);
 return {from,to,days,previousFrom};
}
function moments(groups:AggregateGroup[]){return groups.reduce((a,g)=>({count:a.count+g.count,sum:a.sum+g.sum,sumSquares:a.sumSquares+g.sumSquares}),{count:0,sum:0,sumSquares:0});}
// Intensity histogram contains only counts from authorized emotional records, never notes.
export function intensityDistribution(groups:AggregateGroup[]){
 const counts=[0,0,0,0,0];
 for(const g of groups){
  if(!g.intensityCounts || g.intensityCounts.length!==5)return {medianIntensity:null,minIntensity:null,maxIntensity:null};
  g.intensityCounts.forEach((count,i)=>{counts[i]!+=count;});
 }
 const total=counts.reduce((a,b)=>a+b,0);
 if(!total)return {medianIntensity:null,minIntensity:null,maxIntensity:null};
 const valueAt=(position:number)=>{let running=0;for(let i=0;i<5;i++){running+=counts[i]!;if(running>=position)return i+1;}return 5;};
 return {medianIntensity:round((valueAt(Math.floor((total+1)/2))+valueAt(Math.floor((total+2)/2)))/2),minIntensity:counts.findIndex(x=>x>0)+1,maxIntensity:counts.findLastIndex(x=>x>0)+1};
}
export function summarize(groups:AggregateGroup[]){
 const m=moments(groups);const emotions=new Map<string,AggregateGroup[]>();
 for(const g of groups)emotions.set(g.emotionId,[...(emotions.get(g.emotionId)??[]),g]);
 return {dataStatus:m.count?'HAS_RECORDS' as const:'INSUFFICIENT_DATA' as const,recordCount:m.count,daysWithRecords:new Set(groups.map(g=>g.day)).size,
  meanIntensity:m.count?round(m.sum/m.count):null,lastRecordedAt:groups.length?new Date(Math.max(...groups.map(g=>Date.parse(g.lastAt)))).toISOString():null,
  frequencies:[...emotions.entries()].sort(([a],[b])=>a.localeCompare(b,'en')).map(([emotionId,entries])=>{const values=moments(entries);return {emotionId,code:entries[0]!.code,name:entries[0]!.name,count:values.count,percentage:round(values.count/m.count*100),meanIntensity:round(values.sum/values.count),...intensityDistribution(entries)};})};
}
export function deviation(groups:AggregateGroup[]){const m=moments(groups);return m.count<2?null:round(Math.sqrt(Math.max(0,m.sumSquares/m.count-(m.sum/m.count)**2)));}
export function taxonomySummary(groups:AggregateGroup[]){
 const total=moments(groups).count,parents=new Map<string,number>(),variants=new Map<string,AggregateGroup[]>();
 for(const group of groups){
  parents.set(group.emotionId,(parents.get(group.emotionId)??0)+group.count);
  if(group.emotionVariantId!==null){const key=`${group.emotionId}:${group.emotionVariantId}`;variants.set(key,[...(variants.get(key)??[]),group]);}
 }
 const partial=groups.some(g=>g.valence===null||g.code===null||(g.emotionVariantId!==null&&g.variantCode===null));
 return {dataStatus:!total?'INSUFFICIENT_DATA' as const:partial?'PARTIAL_CLASSIFICATION' as const:'HAS_RECORDS' as const,
  recordCount:total,withoutVariantCount:moments(groups.filter(g=>g.emotionVariantId===null)).count,
  variantFrequencies:[...variants.entries()].sort(([a],[b])=>a.localeCompare(b,'en')).map(([,entries])=>{
   const first=entries[0]!,m=moments(entries);return {emotionId:first.emotionId,emotionCode:first.code,emotionName:first.name,
    emotionVariantId:first.emotionVariantId!,code:first.variantCode,name:first.variantName,recordCount:m.count,
    percentageOfRecords:round(m.count/total*100),percentageWithinEmotion:round(m.count/parents.get(first.emotionId)!*100),meanIntensity:round(m.sum/m.count)};
  }),
  valenceDistribution:(['POSITIVE','NEGATIVE','UNCLASSIFIED'] as const).map(valence=>{
   const m=moments(groups.filter(g=>(g.valence??'UNCLASSIFIED')===valence));
   return {valence,recordCount:m.count,percentage:total?round(m.count/total*100):null,meanIntensity:m.count?round(m.sum/m.count):null};
  }),
 };
}
function window(from:number,to:number,history:number,now:number){return {from:new Date(from).toISOString(),to:new Date(to).toISOString(),timezone:'UTC' as const,days:(to-from)/DAY,effectiveFrom:history>=to?null:new Date(Math.max(from,history)).toISOString(),historyComplete:history<=from,periodComplete:to<=now};}
export function calculate(patientId:string,relationshipId:string,historyFrom:string,groups:AggregateGroup[],range:ReturnType<typeof period>,advanced:boolean,now=Date.now(),premium=false){
 const history=Date.parse(historyFrom),current=groups.filter(g=>Date.parse(g.day+'T00:00:00.000Z')>=range.from&&Date.parse(g.day+'T00:00:00.000Z')<range.to);
 const currentSummary=summarize(current),currentWindow=window(range.from,range.to,history,now);
 const basic={patientId,relationshipId,interpretation:'DESCRIPTIVE_ONLY' as const,window:currentWindow,summary:currentSummary,
  daily:Array.from({length:range.days},(_,i)=>{const start=range.from+i*DAY,end=start+DAY,date=new Date(start).toISOString().slice(0,10),m=moments(current.filter(g=>g.day===date));
   const coverage=end<=history?'OUTSIDE_SHARED_HISTORY' as const:start<history?'PARTIAL_HISTORY' as const:end>now?'IN_PROGRESS' as const:'AVAILABLE' as const;
   return {date,coverage,recordCount:m.count,meanIntensity:m.count?round(m.sum/m.count):null};})};
 const emotions=new Map<string,{date:string;emotionId:string;name:string|null;groups:AggregateGroup[]}>();
 for(const g of current){const key=g.day+':'+g.emotionId;const row=emotions.get(key);if(row)row.groups.push(g);else emotions.set(key,{date:g.day,emotionId:g.emotionId,name:g.name,groups:[g]});}
 const emotionDays=[...emotions.values()].map(e=>({date:e.date,emotionId:e.emotionId,name:e.name,recordCount:moments(e.groups).count,medianIntensity:intensityDistribution(e.groups).medianIntensity})).sort((a,b)=>a.date.localeCompare(b.date)||a.emotionId.localeCompare(b.emotionId));
 const tags=new Map<string,{tag:string;recordCount:number}>();
 for(const g of current)for(const tag of new Set(g.contextTags??[])){const item=tags.get(tag);if(item)item.recordCount+=g.count;else tags.set(tag,{tag,recordCount:g.count});}
 const contextCounts=[...tags.values()].sort((a,b)=>b.recordCount-a.recordCount||a.tag.localeCompare(b.tag));
 const base={...basic,quality:quality(basic.daily,currentSummary.recordCount),emotionDays,contextCounts};
 if(!advanced)return base;
 const previous=groups.filter(g=>Date.parse(g.day+'T00:00:00.000Z')>=range.previousFrom&&Date.parse(g.day+'T00:00:00.000Z')<range.from),previousSummary=summarize(previous),previousWindow=window(range.previousFrom,range.from,history,now);
 const status=!currentWindow.historyComplete||!previousWindow.historyComplete?'PARTIAL_HISTORY' as const:!currentWindow.periodComplete?'INCOMPLETE_PERIOD' as const:currentSummary.recordCount<2||previousSummary.recordCount<2?'INSUFFICIENT_DATA' as const:'COMPARABLE' as const;
 const currentMoments=moments(current),previousMoments=moments(previous);
 const frequencies=new Set([...currentSummary.frequencies,...previousSummary.frequencies].map(f=>f.emotionId));
 const anxietyGroups=current.filter(g=>g.code==='ANXIETY'),anxiety=moments(anxietyGroups),sd=deviation(current);
 return {...base,...enrich(groups,basic.daily,historyFrom,range.from,range.to,premium,status==='COMPARABLE',status==='COMPARABLE'?round(currentSummary.meanIntensity!-previousSummary.meanIntensity!):null),taxonomy:taxonomySummary(current),variability:{status:sd===null?'INSUFFICIENT_DATA' as const:'AVAILABLE' as const,method:'POPULATION_STANDARD_DEVIATION' as const,minimumRecords:2 as const,intensityStandardDeviation:sd},
  previous:{window:previousWindow,summary:{...previousSummary,intensityStandardDeviation:deviation(previous)}},
  comparison:{status,minimumRecordsPerPeriod:2 as const,recordCountDelta:status==='COMPARABLE'?currentSummary.recordCount-previousSummary.recordCount:null,
   meanIntensityDelta:status==='COMPARABLE'?round(currentMoments.sum/currentMoments.count-previousMoments.sum/previousMoments.count):null,
   emotionShareChanges:status==='COMPARABLE'?[...frequencies].sort().map(emotionId=>({emotionId,percentagePointDelta:round(((currentSummary.frequencies.find(f=>f.emotionId===emotionId)?.count??0)/currentMoments.count-(previousSummary.frequencies.find(f=>f.emotionId===emotionId)?.count??0)/previousMoments.count)*100)})):[]},
  anxiety:{dataStatus:current.some(g=>g.code===null)?'PARTIAL_CLASSIFICATION' as const:currentMoments.count?'HAS_RECORDS' as const:'INSUFFICIENT_DATA' as const,emotionCode:'ANXIETY' as const,recordCount:anxiety.count,percentage:currentMoments.count&&!current.some(g=>g.code===null)?round(anxiety.count/currentMoments.count*100):null,meanIntensity:anxiety.count?round(anxiety.sum/anxiety.count):null,unclassifiedRecords:moments(current.filter(g=>g.code===null)).count},
 };
}
