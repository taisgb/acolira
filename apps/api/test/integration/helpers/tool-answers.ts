import type {Definition,Field} from '../../../src/modules/tools/definition.js';
import {applicable,type EngineContext} from '../../../src/modules/tools/engine.js';
// Synthetic inputs exercise every published contract through fastify.inject, never real patient data.
export function minimumAnswers(def:Definition,configuration:Record<string,unknown>){
 const context:EngineContext={answers:{},config:configuration,session:{phase:def.code==='TCC-002'?'REVIEW':def.rules.phases[0],sourceAvailable:false},artifact:{},emotionIds:new Set(['01996c00-0000-7000-8000-000000000001'])};
 function value(field:Field,key:string):unknown{
  switch(field.kind){
   case 'text':return 'Synthetic '+key;
   case 'number':return field.min;
   case 'boolean':return true;
   case 'choice':return field.options[0]!.id;
   case 'emotion':return [...context.emotionIds][0];
   case 'date_time':return '2026-09-25T12:00:00Z';
   case 'reference':{const values=context[field.source==='answer'?'answers':field.source][field.key] as (string|{id:string})[];const first=values[0]!;return typeof first==='string'?first:first.id;}
   case 'list':return Array.from({length:field.min},(_,i)=>value(field.item,key+i));
   case 'object':return Object.fromEntries(field.fields.filter(f=>f.required).map(f=>[f.key,value(f.field,key+f.key)]));
  }
 }
 for(const s of def.steps){
  if(!s.required||!s.config.answer||!applicable(s,context))continue;
  if(s.config.repeatBy){const markers=context.answers[s.config.repeatBy] as {id:string}[];context.answers[s.key]=Object.fromEntries(markers.map(m=>[m.id,value(s.config.answer!,s.key+m.id)]));}
  else context.answers[s.key]=value(s.config.answer,s.key);
  if(s.config.minCombinedItems)context.answers[s.key]={away:['Synthetic action']};
 }
 return {answers:context.answers,phase:context.session.phase as 'MAIN'|'PLAN'|'REVIEW'|'CREATE'};
}
