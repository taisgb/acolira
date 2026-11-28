import type { AggregateGroup } from './repository.js';
import { summarize } from './statistics.js';

// Product thresholds control display, not clinical validity.
export const RULES = { version: 'descriptive-v1', minimumRecords: 5, minimumDays: 3, contextMinimum: 3 } as const;
const round = (n:number) => Math.round(n * 10000) / 10000;
type Daily = { date:string; coverage:string; recordCount:number; meanIntensity:number|null };
export function quality(daily:Daily[], recordCount:number) {
 const complete = daily.filter(d => d.coverage === 'AVAILABLE');
 const recorded = complete.filter(d => d.recordCount > 0).length;
 return { recordCount, completeAccessibleDays:complete.length, daysWithRecords:recorded,
  coveragePercentage:complete.length ? round(recorded / complete.length * 100) : null,
  daysWithoutRecords:complete.filter(d=>!d.recordCount).map(d=>d.date),
  partialDays:daily.filter(d=>d.coverage !== 'AVAILABLE').length,
  minimumRecords:RULES.minimumRecords, minimumDays:RULES.minimumDays,
  sufficientForPatterns:complete.reduce((n,d)=>n+d.recordCount,0) >= RULES.minimumRecords && recorded >= RULES.minimumDays };
}
export function enrich(groups:AggregateGroup[], daily:Daily[], historyFrom:string, from:number, to:number, premium:boolean, comparable:boolean, delta:number|null) {
 const current=groups.filter(g=>Date.parse(g.day+'T00:00:00Z') >= from && Date.parse(g.day+'T00:00:00Z') < to);
 const summary=summarize(current), q=quality(daily,summary.recordCount);
 const timeline=summary.frequencies.map(f=>({...f, days:daily.map(d=>{
  const selected=current.filter(g=>g.emotionId===f.emotionId && g.day===d.date),s=summarize(selected);
  return {date:d.date,recordCount:s.recordCount,meanIntensity:s.meanIntensity,coverage:d.coverage};
 })}));
 const heatmap=Array.from({length:168},(_,i)=>{
  const weekday=Math.floor(i/24),hour=i%24;
  const selected=current.filter(g=>new Date(g.day+'T00:00:00Z').getUTCDay()===weekday && g.hour===hour),s=summarize(selected);
  const accessibleOccurrences=daily.filter(d=>d.coverage==='AVAILABLE' && new Date(d.date+'T00:00:00Z').getUTCDay()===weekday).length;
  return {weekday,hour,recordCount:s.recordCount,meanIntensity:s.meanIntensity,accessibleOccurrences};
 });
 const recurrences=timeline.filter(f=>f.count>=RULES.minimumRecords && f.days.filter(d=>d.recordCount>0 && d.coverage==='AVAILABLE').length>=RULES.minimumDays)
  .map(f=>({emotionId:f.emotionId,name:f.name,recordCount:f.count,daysWithRecords:f.days.filter(d=>d.recordCount>0).length}));
 const insights:{id:string;rule:string;text:string;sampleSize:number;days:number}[]=[];
 if(q.sufficientForPatterns) {
  const dominant=[...summary.frequencies].sort((a,b)=>b.count-a.count||a.emotionId.localeCompare(b.emotionId))[0];
  if(dominant)insights.push({id:'most-recorded',rule:RULES.version+':frequency',text:`${dominant.name ?? 'Emoção sem classificação'} aparece em ${dominant.count} de ${summary.recordCount} registros (${dominant.percentage.toFixed(1)}%).`,sampleSize:summary.recordCount,days:q.daysWithRecords});
  if(comparable && delta!==null)insights.push({id:'comparison',rule:RULES.version+':comparison',text:`A intensidade média registrada variou ${delta>0?'+':''}${delta.toFixed(2)} em relação ao período anterior de mesma duração. Essa diferença não indica melhora ou piora clínica.`,sampleSize:summary.recordCount,days:q.daysWithRecords});
  const slot=[...heatmap].sort((a,b)=>b.recordCount-a.recordCount||a.weekday-b.weekday||a.hour-b.hour)[0];
  if(slot && slot.recordCount>=RULES.minimumRecords)insights.push({id:'time-concentration',rule:RULES.version+':time',text:`${slot.recordCount} registros ocorreram em ${['domingos','segundas','terças','quartas','quintas','sextas','sábados'][slot.weekday]}, entre ${slot.hour}h e ${slot.hour+1}h (horário local do paciente). Isso descreve horários de registro, sem explicar suas causas.`,sampleSize:slot.recordCount,days:q.daysWithRecords});
 }
 const contexts=premium ? [...new Set(current.flatMap(g=>g.contextTags??[]))].sort().map(tag=>{
  const selected=current.filter(g=>g.contextTags?.includes(tag)),s=summarize(selected);
  return {tag,recordCount:s.recordCount,daysWithRecords:s.daysWithRecords,meanIntensity:s.meanIntensity,
   status:s.recordCount>=RULES.contextMinimum && s.daysWithRecords>=RULES.minimumDays?'AVAILABLE' as const:'INSUFFICIENT_DATA' as const,
   frequencies:s.recordCount>=RULES.contextMinimum && s.daysWithRecords>=RULES.minimumDays?s.frequencies:[]};
 }) : null;
 const sharedCount=current.filter(g=>(g.contextTags?.length??0)>0).reduce((n,g)=>n+g.count,0);
 return {quality:q,timeline,patterns:{status:q.sufficientForPatterns?'AVAILABLE' as const:'INSUFFICIENT_DATA' as const,timezone:'PATIENT_LOCAL',heatmap,recurrences:q.sufficientForPatterns?recurrences:[]},
  insights,contexts,contextCoverage:premium?{recordsWithSharedTags:sharedCount,totalRecords:summary.recordCount,minimumRecords:RULES.contextMinimum}:null,
  preparation:premium?{activities:[] as {status:string;count:number}[],sampleSize:summary.recordCount,insights:insights.map(i=>i.text),questions:summary.recordCount?[
   'O que faz sentido para você ao olhar para os registros deste período?',
   'Há situações que gostaria de explorar a partir das emoções registradas?',
   ...(comparable?['Como você compreende as diferenças entre os dois períodos?']:[]),
   ...(contexts?.some(c=>c.status==='AVAILABLE')?['Como você percebe as emoções nos contextos que escolheu compartilhar?']:[]),
  ]:[],limitations:[
   'Síntese de registros emocionais autorizados; não inclui itens de “Para falar na próxima sessão”, comentários livres ou áudios.',
   'Ausência de registros não significa ausência de emoções ou melhora.',
   ...(Date.parse(historyFrom)>from?['O histórico compartilhado cobre apenas parte do período.']:[]),
   ...(daily.some(d=>d.coverage==='IN_PROGRESS')?['O período está em andamento.']:[]),
   'Associações entre contexto e emoção são exploratórias e não estabelecem causalidade.',
  ]}:null};
}
