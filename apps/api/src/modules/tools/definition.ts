import {z} from 'zod';
export type Field=
 |{kind:'text';min:number;max:number}
 |{kind:'number';min:number;max:number;integer:boolean}
 |{kind:'boolean'}
 |{kind:'choice';options:{id:string;label:string}[]}
 |{kind:'emotion'}
 |{kind:'date_time'}
 |{kind:'reference';source:'answer'|'config'|'artifact';key:string}
 |{kind:'list';min:number;max:number;item:Field;unique:boolean;exclusive?:string[]|undefined}
 |{kind:'object';fields:{key:string;required:boolean;field:Field}[];minFilled:number};
const option=z.strictObject({id:z.string().min(1).max(100),label:z.string().min(1).max(200)});
export const fieldSchema:z.ZodType<Field>=z.lazy(()=>z.discriminatedUnion('kind',[
 z.strictObject({kind:z.literal('text'),min:z.number().int().min(0).max(4000),max:z.number().int().min(1).max(4000)}).refine(f=>f.min<=f.max),
 z.strictObject({kind:z.literal('number'),min:z.number().finite(),max:z.number().finite(),integer:z.boolean()}).refine(f=>f.min<=f.max),
 z.strictObject({kind:z.literal('boolean')}),z.strictObject({kind:z.literal('choice'),options:z.array(option).min(1).max(100)}).refine(f=>new Set(f.options.map(o=>o.id)).size===f.options.length),
 z.strictObject({kind:z.literal('emotion')}),z.strictObject({kind:z.literal('date_time')}),
 z.strictObject({kind:z.literal('reference'),source:z.enum(['answer','config','artifact']),key:z.string().min(1).max(100)}),
 z.strictObject({kind:z.literal('list'),min:z.number().int().min(0),max:z.number().int().min(1).max(100),item:fieldSchema,unique:z.boolean(),exclusive:z.array(z.string()).max(10).optional()}).refine(f=>f.min<=f.max),
 z.strictObject({kind:z.literal('object'),fields:z.array(z.strictObject({key:z.string().min(1).max(100),required:z.boolean(),field:fieldSchema})).min(1).max(20),minFilled:z.number().int().min(0).max(20)}).refine(f=>new Set(f.fields.map(x=>x.key)).size===f.fields.length),
]));
const predicate=z.strictObject({source:z.enum(['answer','config','session']),key:z.string().max(100),op:z.enum(['eq','in','exists','missing']),value:z.union([z.string(),z.boolean(),z.array(z.string()).max(20)]).optional()});
export const conditionSchema=z.strictObject({all:z.array(predicate).min(1).max(10)});
export const component=z.enum(['info','info_action','short_text','long_text','emotion_selector','scale','scale_pair','single_choice','multi_select','choice_cards','repeatable_text','repeatable_object','two_column_text','two_column_repeatable','option_matrix','dynamic_select','timer','timer_optional','date_time','conditional_branch','checkpoint','body_map','dialogue_turn','transform_preview','compiled_summary','preview_confirm','versioned_card','breathing_pacer','guided_sequence','source_context']);
export const stepSchema=z.strictObject({
 id:z.uuid(),key:z.string().min(1).max(60),type:component,title:z.string().min(1).max(500),description:z.string().max(6000),required:z.boolean(),order:z.number().int().nonnegative(),
 condition:conditionSchema.nullable(),
 config:z.strictObject({
  originalComponent:z.string().max(100),sourceLogic:z.string().max(3000),requiredSource:z.string().max(50),
  answer:fieldSchema.nullable(),repeatBy:z.string().max(60).optional(),
  sourceKeys:z.array(z.string().max(60)).max(30).optional(),prefix:z.string().max(500).optional(),
  timerSeconds:z.array(z.number().int().min(0).max(600)).max(10).optional(),interruptible:z.literal(true).optional(),
  phase:z.enum(['MAIN','PLAN','REVIEW','CREATE','USE']).optional(),
  minCombinedItems:z.number().int().min(1).max(20).optional(),
  technicalDescription:z.string().max(6000).optional(),
  durationFrom:z.string().regex(/^(answer|config):[A-Za-z0-9_-]{1,60}$/).optional(),
  durationDivisor:z.number().int().min(1).max(10).optional(),
 }),
}).superRefine((s,ctx)=>{
 const readOnly=['source_context','info','info_action','transform_preview','compiled_summary','versioned_card','conditional_branch','guided_sequence','breathing_pacer','timer','timer_optional','checkpoint'];
 if(readOnly.includes(s.type)&&s.config.answer!==null)ctx.addIssue({code:'custom',message:'Read-only component cannot accept answers'});
 if(['scale','short_text','long_text','single_choice','body_map','preview_confirm'].includes(s.type)&&s.config.answer===null)ctx.addIssue({code:'custom',message:'Input component requires an answer contract'});
});
export type Step=z.infer<typeof stepSchema>;
export const definitionSchema=z.strictObject({
 schemaVersion:z.literal(1),code:z.string().regex(/^(SG|TCC|ACT|DBT|GES|TE)-\d{3}$/),name:z.string().min(1).max(200),slug:z.string().min(1).max(200),version:z.string().regex(/^\d+\.\d+$/),
 category:z.enum(['SELF_GUIDED','THERAPEUTIC']),usageLevel:z.enum(['SELF_GUIDED','CLINICIAN_ASSIGNED','CLINICIAN_SUPERVISED']),ownerType:z.literal('PLATFORM'),
 estimatedDuration:z.string().min(1).max(200),description:z.string().max(4000),
 source:z.strictObject({documentVersion:z.literal('0.3'),sha256:z.string().regex(/^[a-f0-9]{64}$/),blocks:z.array(z.union([z.strictObject({paragraph:z.string()}),z.strictObject({table:z.array(z.array(z.string()))})])).max(150)}),
 approaches:z.array(z.string()).max(5),goals:z.array(z.string()).max(20),topics:z.array(z.string()).max(20),
 rules:z.strictObject({firstAssignmentInstruction:z.boolean(),requiresGuidance:z.boolean(),requiresContentReview:z.boolean().optional(),phases:z.array(z.enum(['MAIN','PLAN','REVIEW','CREATE','USE'])).min(1).max(5),artifact:z.boolean()}),
 assignmentFields:z.array(z.strictObject({key:z.string().max(100),required:z.boolean(),field:fieldSchema})).max(30),
 defaults:z.record(z.string(),z.unknown()),steps:z.array(stepSchema).min(1).max(60),
}).superRefine((v,ctx)=>{
 if(new Set(v.steps.map(s=>s.key)).size!==v.steps.length||new Set(v.steps.map(s=>s.id)).size!==v.steps.length)ctx.addIssue({code:'custom',message:'Duplicate step'});
 if((v.category==='SELF_GUIDED')!==(v.usageLevel==='SELF_GUIDED'))ctx.addIssue({code:'custom',message:'Category and usage mismatch'});
 for(const [i,s] of v.steps.entries()){
  for(const p of s.condition?.all??[])if(p.source==='answer'&&!v.steps.slice(0,i).some(x=>x.key===p.key))ctx.addIssue({code:'custom',message:'Condition must reference an earlier step'});
  if(s.config.repeatBy&&!v.steps.slice(0,i).some(x=>x.key===s.config.repeatBy))ctx.addIssue({code:'custom',message:'Repeater must reference earlier step'});
 }
});
export type Definition=z.infer<typeof definitionSchema>;
