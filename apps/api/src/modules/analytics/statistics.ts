import type { AggregateGroup } from './repository.js';
// Pure statistics shared by calculation and enrichment; no orchestration dependencies.
export const round=(n:number)=>Math.round((n+Number.EPSILON)*10000)/10000;
export function moments(groups:AggregateGroup[]){return groups.reduce((a,g)=>({count:a.count+g.count,sum:a.sum+g.sum,sumSquares:a.sumSquares+g.sumSquares}),{count:0,sum:0,sumSquares:0});}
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
