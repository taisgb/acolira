import {z} from 'zod';
import {AppError} from '../../shared/errors.js';
import type {Definition,Field,Step} from './definition.js';
export type Values=Record<string,unknown>;
export type EngineContext={answers:Values;config:Values;session:Values;artifact:Values;emotionIds:Set<string>};
const invalid=()=>{throw new AppError('INVALID_TOOL_ANSWER',400);};
function own(values:Values,key:string):unknown{return Object.hasOwn(values,key)?values[key]:undefined;}
function object(value:unknown):value is Values{return value!==null&&typeof value==='object'&&!Array.isArray(value);}
function options(field:Extract<Field,{kind:'reference'}>,context:EngineContext):string[]{
 const source=context[field.source==='answer'?'answers':field.source];const values=own(source,field.key);
 if(!Array.isArray(values))return [];
 return values.map(v=>object(v)&&typeof v.id==='string'?v.id:typeof v==='string'?v:'').filter(Boolean);
}
export function validateValue(field:Field,value:unknown,context:EngineContext):void{
 switch(field.kind){
  case 'text':if(typeof value!=='string'||value.length<field.min||value.length>field.max||(field.min>0&&!value.trim()))invalid();return;
  case 'number':if(typeof value!=='number'||!Number.isFinite(value)||value<field.min||value>field.max||(field.integer&&!Number.isInteger(value)))invalid();return;
  case 'boolean':if(typeof value!=='boolean')invalid();return;
  case 'choice':if(typeof value!=='string'||!field.options.some(o=>o.id===value))invalid();return;
  case 'emotion':if(typeof value!=='string'||!context.emotionIds.has(value))invalid();return;
  case 'date_time':if(!z.iso.datetime({offset:true}).safeParse(value).success)invalid();return;
  case 'reference':if(typeof value!=='string'||!options(field,context).includes(value))invalid();return;
  case 'list':{
   if(!Array.isArray(value)||value.length<field.min||value.length>field.max)invalid();
   const list=value as unknown[];
   if(field.unique&&new Set(list.map(v=>JSON.stringify(v))).size!==list.length)invalid();
   if(list.length>1&&field.exclusive?.some(v=>list.includes(v)))invalid();
   for(const v of list)validateValue(field.item,v,context);
   // Stable item IDs must be unique even when other fields differ.
   const ids=list.filter(object).map(v=>v.id).filter(v=>typeof v==='string');if(new Set(ids).size!==ids.length)invalid();return;
  }
  case 'object':{
   if(!object(value))invalid();const record=value as Values;
   if(Object.keys(record).some(k=>!field.fields.some(f=>f.key===k)))invalid();
   let filled=0;for(const f of field.fields){const v=own(record,f.key);if(v===undefined){if(f.required)invalid();continue;}validateValue(f.field,v,context);if(v!==''&&(!Array.isArray(v)||v.length>0))filled++;}
   if(filled<field.minFilled)invalid();return;
  }
 }
}
export function applicable(step:Step,context:EngineContext):boolean{
 return (step.condition?.all??[]).every(p=>{
  const value=own(context[p.source==='answer'?'answers':p.source],p.key);
  if(p.op==='exists')return value!==undefined&&value!==null;
  if(p.op==='missing')return value===undefined||value===null;
  if(p.op==='eq')return value===p.value;
  return Array.isArray(p.value)&&typeof value==='string'&&p.value.includes(value);
 });
}
export function validateAnswers(definition:Definition,context:EngineContext,complete=false){
 if(definition.code==='TE-001'&&definition.version!=='1.0'){
  const value=context.answers['02'];if(object(value)&&Array.isArray(value.secondary)&&value.secondary.includes(value.primary))invalid();
 }
 for(const key of Object.keys(context.answers))if(!definition.steps.some(s=>s.key===key))invalid();
 for(const step of definition.steps){
  const value=own(context.answers,step.key),enabled=applicable(step,context);
  if(!enabled||step.config.answer===null){if(value!==undefined)invalid();continue;}
  if(value===undefined){if(complete&&step.required)throw new AppError('TOOL_REQUIRED_ANSWER_MISSING',400);continue;}
  if(step.config.repeatBy){
   const markers=own(context.answers,step.config.repeatBy);if(!Array.isArray(markers)||!object(value))invalid();
   const keys=(markers as Values[]).map(v=>v.id);const mapped=value as Values;
   if(Object.keys(mapped).some(k=>!keys.includes(k)))invalid();
   if(complete&&step.required&&keys.some(k=>typeof k!=='string'||!Object.hasOwn(mapped,k)||mapped[k]===undefined))invalid();
   for(const v of Object.values(mapped))validateValue(step.config.answer,v,context);
  }else validateValue(step.config.answer,value,context);
  if(step.config.minCombinedItems&&object(value)&&Object.values(value).reduce<number>((n,v)=>n+(Array.isArray(v)?v.length:0),0)<step.config.minCombinedItems)invalid();
 }
}
export function validateAssignment(definition:Definition,value:Values,emotionIds:Set<string>):Values{
 const result={...definition.defaults,...value};
 validateValue({kind:'object',fields:definition.assignmentFields,minFilled:0},result,{answers:{},config:result,session:{},artifact:{},emotionIds});
 return result;
}
/** Drafts keep incomplete input, but obey the same keys, types and size limits. */
export function validateDrafts(definition:Definition,drafts:Values,context:EngineContext){
 const draftContext={...context,answers:{...context.answers,...drafts}};
 function partial(field:Field,value:unknown):void{
  if(value===null||value==='')return;
  if(field.kind==='object'){
   if(!object(value)||Object.keys(value).some(k=>!field.fields.some(f=>f.key===k)))invalid();
   for(const [key,v] of Object.entries(value as Values))partial(field.fields.find(f=>f.key===key)!.field,v);
  }else if(field.kind==='list'){
   if(!Array.isArray(value)||value.length>field.max)invalid();for(const v of value as unknown[])partial(field.item,v);
  }else if(field.kind==='text'){
   if(typeof value!=='string'||value.length>field.max)invalid();
  }else if(field.kind==='number'){
   if(typeof value!=='number'||!Number.isFinite(value)||Math.abs(value)>1000000)invalid();
  }else if(field.kind==='date_time'){
   if(typeof value!=='string'||value.length>64)invalid();
  }else validateValue(field,value,draftContext);
 }
 for(const [key,value] of Object.entries(drafts)){
  const step=definition.steps.find(s=>s.key===key);
  if(!step?.config.answer||!applicable(step,draftContext)||Object.hasOwn(context.answers,key))invalid();
  if(step!.config.repeatBy){
   if(!object(value))invalid();const markers=draftContext.answers[step!.config.repeatBy];
   const ids=Array.isArray(markers)?markers.filter(object).map(v=>v.id):[];
   for(const [id,v] of Object.entries(value as Values)){if(!ids.includes(id))invalid();partial(step!.config.answer!,v);}
  }else partial(step!.config.answer!,value);
 }
}

