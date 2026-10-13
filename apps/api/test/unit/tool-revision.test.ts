import {expect,it} from 'vitest';
import oldCatalog from '../../catalog/library-v03.json' with {type:'json'};
import catalog from '../../catalog/library-v11.json' with {type:'json'};
import {definitionSchema} from '../../src/modules/tools/definition.js';
import {validateAnswers,validateDrafts,validateAssignment,applicable,type EngineContext} from '../../src/modules/tools/engine.js';
import {mutation,visibleSteps,timerSettings,toggleSelection,stepValid,initialValues,referenceOptions,reconcile,canReview,previewRows,formatAnswer,type ToolDefinition} from '../../../../packages/contracts/src/tools.js';
const emotion='01996c00-0000-7000-8000-000000000001';
const def=(code:string)=>definitionSchema.parse(catalog.find(d=>d.code===code));
const runtime=(code:string)=>def(code) as unknown as ToolDefinition;
const context=(answers:Record<string,unknown>={},config:Record<string,unknown>={},phase='MAIN',sourceAvailable=false):EngineContext=>({answers,config,session:{phase,sourceAvailable},artifact:{},emotionIds:new Set([emotion])});
function apply(code:string,values:Record<string,unknown>,config:Record<string,unknown>={},phase='MAIN'){
 config={...def(code).defaults,...config};
 const definition=def(code),result=mutation(runtime(code),values,config,phase,[],null);
 const answers=Object.fromEntries(result.answers.filter(a=>a.value!==null).map(a=>[definition.steps.find(s=>s.id===a.stepId)!.key,a.value]));
 const ctx=context(answers,config,phase);validateAnswers(definition,ctx);validateDrafts(definition,result.draftAnswers,ctx);return result;
}
it('publishes twenty independent 1.1 contracts without reusing old step IDs',()=>{
 expect(catalog).toHaveLength(20);const oldIds=new Set(oldCatalog.flatMap(d=>d.steps.map(s=>s.id)));
 for(const d of catalog){const parsed=definitionSchema.parse(d);expect(parsed.version).toBe('1.1');expect(parsed.steps.every(s=>!oldIds.has(s.id))).toBe(true);expect(parsed.steps.every(s=>!s.description.includes('[texto]'))).toBe(true);}
});
it('keeps linked intensity in 1–5 and makes unavailable origins standalone',()=>{
 const d=def('TCC-001'),linked=d.steps.find(s=>s.key==='08L')!,standalone=d.steps.find(s=>s.key==='08')!;
 expect(linked.config.answer).toMatchObject({min:1,max:5});expect(standalone.config.answer).toMatchObject({min:0,max:10});
 const keys=visibleSteps(runtime('TCC-001'),{}, {},'MAIN','origin',false).map(s=>s.key);expect(keys).toContain('00B');expect(keys).not.toContain('08L');
 expect(()=>validateAnswers(d,context({'08L':0},{},'MAIN',true))).toThrow();expect(()=>validateAnswers(d,context({'08L':5},{},'MAIN',true))).not.toThrow();
});
it.each(['sim','nao-sei'])('does not plan opposite action when the facts answer is %s',answer=>{
 const d=def('DBT-002'),ctx=context({'05':'nao','05F':answer,'06':'provavelmente-nao'},{reviewEnabled:true},'PLAN');
 expect(applicable(d.steps.find(s=>s.key==='07')!,ctx)).toBe(false);expect(canReview(runtime('DBT-002'),ctx.answers,ctx.config)).toBe(false);
 ctx.answers['07']='Ação insegura';expect(()=>validateAnswers(d,ctx)).toThrow();
});
it('requires a content review acknowledgement in the new opposite-action assignment',()=>{
 expect(()=>validateAssignment(def('DBT-002'),{priorGuidanceConfirmed:true},new Set([emotion]))).toThrow();
 expect(validateAssignment(def('DBT-002'),{priorGuidanceConfirmed:true,contentReviewConfirmed:true},new Set([emotion])).contentReviewConfirmed).toBe(true);
});
it('keeps plan steps out of the review editor without deleting saved plan values',()=>{
 const d=runtime('TCC-002'),values={'01':'movimento-ambiente','02':'Caminhar cinco minutos','03':'ate-5-min','10':'sim'};
 const keys=visibleSteps(d,values,{},'REVIEW',null).map(s=>s.key);expect(keys).not.toContain('01');expect(keys).toContain('10');
 const saved=apply('TCC-002',values,{},'REVIEW');expect(saved.answers.some(a=>a.stepId===d.steps.find(s=>s.key==='01')!.id)).toBe(true);
});
it('persists incomplete objects and finite out-of-range numbers as bounded drafts',()=>{
 const result=apply('TE-001',{'02':{primary:emotion},'03':25});expect(result.draftAnswers).toEqual({'03':25});
 expect(()=>validateDrafts(def('TE-001'),{'02':{unexpected:'no'}},context())).toThrow();
 expect(()=>validateDrafts(def('TE-001'),{'01':'x'.repeat(4001)},context())).toThrow();
});
it('keeps an incomplete alternative and its matrix entry together as recoverable drafts',()=>{
 const result=apply('TCC-003',{'04':[{id:'a',text:'Uma alternativa'},{id:'b',text:''}],'05':{a:{advantages:'Ajuda',costs:'Tempo'}}});
 expect(result.draftAnswers['04']).toBeDefined();expect(result.draftAnswers['05']).toBeDefined();
 const loaded=initialValues({answers:[],draftAnswers:result.draftAnswers,configuration:{},phase:'PLAN'});expect(loaded['04']).toEqual([{id:'a',text:'Uma alternativa'},{id:'b',text:''}]);
});
it('removes orphan marker answers and shows the real region',()=>{
 const values={'01':[{id:'m1',bodyRegionId:'cabeca',view:'front'}],'02':{m1:['calor'],m2:['frio']},'03':{m2:5}};
 const cleaned=reconcile(runtime('GES-002'),values,{},'MAIN',null);expect(cleaned['02']).toEqual({m1:['calor']});expect(cleaned['03']).toEqual({});expect(()=>apply('GES-002',cleaned)).not.toThrow();
});
it('translates references using text and applies exclusive choices',()=>{
 expect(formatAnswer({kind:'text',min:1,max:100},'front',{})).toBe('front');
 expect(referenceOptions([{id:'a',text:'Minha ação'}])).toEqual([{id:'a',label:'Minha ação'}]);
 const step=runtime('TE-002').steps.find(s=>s.config.answer?.kind==='list')!,field=step.config.answer!;
 if(field.kind!=='list')throw new Error('fixture');expect(toggleSelection(['autonomia-competencia'],'ainda-nao-sei',field)).toEqual(['ainda-nao-sei']);expect(toggleSelection(['ainda-nao-sei'],'autonomia-competencia',field)).toEqual(['autonomia-competencia']);
});
it('prevents the primary emotion from being repeated as secondary',()=>{
 expect(reconcile(runtime('TE-001'),{'02':{primary:emotion,secondary:[emotion]}},{},'MAIN',null)['02']).toEqual({primary:emotion,secondary:[]});
 expect(()=>validateAnswers(def('TE-001'),context({'02':{primary:emotion,secondary:[emotion]}}))).toThrow();
});
it('honors chosen guide duration, clinician timing and free observation',()=>{
 const d=runtime('SG-003'),guides=d.steps.filter(s=>s.type==='guided_sequence');
 expect(guides.length).toBeGreaterThan(0);expect(guides.reduce((n,s)=>n+(timerSettings(s,{'01':'2-minutos'},{}).seconds[0]||0),0)).toBeGreaterThanOrEqual(120);
 const observation=runtime('ACT-001').steps.find(s=>s.type==='timer')!;expect(timerSettings(observation,{}, {timerSeconds:'30'})).toMatchObject({seconds:[30],breathing:false});
 const free=runtime('GES-001').steps.find(s=>s.type==='timer_optional')!;expect(timerSettings(free,{}, {timerSeconds:'livre'}).seconds).toEqual([0]);
});
it('prefills and previews the card while requiring explicit true confirmation',()=>{
 const d=runtime('TE-003'),values=initialValues({answers:[],configuration:{initialTexts:{C04:'Mensagem pessoal'}},phase:'CREATE'});expect(values.C04).toBe('Mensagem pessoal');
 const confirm=d.steps.find(s=>s.key==='C06')!;expect(previewRows(confirm,d,values,null)[0]).toMatchObject({key:'C04',value:'Mensagem pessoal'});expect(stepValid(confirm,false,values,{})).toBe(false);expect(stepValid(confirm,true,values,{})).toBe(true);
 expect(formatAnswer(d.steps.find(s=>s.key==='C05')!.config.answer,[{id:'a',text:'Pedir apoio'}],{})).toContain('Pedir apoio');
});
