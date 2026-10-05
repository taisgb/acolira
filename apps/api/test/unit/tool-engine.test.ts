import {describe,it,expect} from 'vitest';
import {v7} from 'uuid';
import {fieldSchema,stepSchema,type Definition,type Step} from '../../src/modules/tools/definition.js';
import {applicable,validateValue,validateAnswers,type EngineContext} from '../../src/modules/tools/engine.js';
const context=():EngineContext=>({answers:{},config:{},session:{},artifact:{},emotionIds:new Set()});
const step=(key:string):Step=>({id:v7(),key,type:'long_text',title:'Test',description:'',required:true,order:0,condition:null,config:{originalComponent:'long_text',sourceLogic:'',requiredSource:'Sim',answer:{kind:'text',min:1,max:200}}});
const definition=(steps:Step[])=>({steps} as Definition);
describe('declarative activity engine',()=>{
 it.each(['__proto__','constructor','toString'])('does not treat inherited %s as a required marker response',id=>{
  const c=context(),markers=step('01'),answer=step('02');
  markers.config.answer={kind:'list',min:1,max:8,unique:true,item:{kind:'object',minFilled:1,fields:[{key:'id',required:true,field:{kind:'text',min:1,max:60}}]}};
  answer.config.repeatBy='01';answer.config.answer={kind:'number',min:0,max:10,integer:true};
  c.answers={'01':[{id}],'02':{}};
  expect(()=>validateAnswers(definition([markers,answer]),c,true)).toThrow();
  c.answers['02']=JSON.parse(JSON.stringify({[id]:5}));
  expect(()=>validateAnswers(definition([markers,answer]),c,true)).not.toThrow();
 });
 it('rejects arbitrary configuration and invalid limits',()=>{
  expect(fieldSchema.safeParse({kind:'number',min:10,max:0,integer:true}).success).toBe(false);
  expect(fieldSchema.safeParse({kind:'text',min:0,max:4000,eval:'code'}).success).toBe(false);
  expect(stepSchema.safeParse({...step('00A'),type:'source_context'}).success).toBe(false);
 });
 it('validates text, intensity and belief scales without clinical interpretation',()=>{
  const c=context();expect(()=>validateValue({kind:'text',min:1,max:5},'abcdef',c)).toThrow();
  expect(()=>validateValue({kind:'number',min:0,max:10,integer:true},15,c)).toThrow();
  expect(()=>validateValue({kind:'number',min:0,max:100,integer:true},100,c)).not.toThrow();
  expect(()=>validateValue({kind:'number',min:0,max:100,integer:true},101,c)).toThrow();
 });
 it('validates option references and exclusive multiselections',()=>{
  const c=context();c.config.modes=[{id:'mode1',label:'Configured label'}];
  expect(()=>validateValue({kind:'reference',source:'config',key:'modes'},'forged',c)).toThrow();
  expect(()=>validateValue({kind:'reference',source:'config',key:'modes'},'mode1',c)).not.toThrow();
  expect(()=>validateValue({kind:'list',min:1,max:2,item:{kind:'text',min:1,max:20},unique:true,exclusive:['unknown']},['unknown','other'],c)).toThrow();
 });
 it('requires independent TCC context only when a source is absent',()=>{
  const c=context(),s=step('00B');s.condition={all:[{source:'session',key:'sourceEmotionalRecordId',op:'missing'}]};
  expect(()=>validateAnswers(definition([s]),c,true)).toThrow();c.session.sourceEmotionalRecordId=v7();
  expect(applicable(s,c)).toBe(false);expect(()=>validateAnswers(definition([s]),c,true)).not.toThrow();
  c.answers['00B']='Duplicated context';expect(()=>validateAnswers(definition([s]),c)).toThrow();
 });
 it('rejects answers for unknown or read-only steps',()=>{
  const c=context(),s=step('00A');s.type='source_context';s.config.answer=null;
  c.answers['00A']='forged';expect(()=>validateAnswers(definition([s]),c)).toThrow();
  c.answers={other:'text'};expect(()=>validateAnswers(definition([s]),c)).toThrow();
 });
 it('validates applicable required branches and rejects inactive answers',()=>{
  const c=context(),s=step('07');s.condition={all:[{source:'answer',key:'05',op:'eq',value:'no'}]};
  const safety=step('05');safety.config.answer={kind:'choice',options:[{id:'yes',label:'Yes'},{id:'no',label:'No'}]};
  c.answers={'05':'yes'};expect(()=>validateAnswers(definition([safety,s]),c,true)).not.toThrow();
  c.answers['07']='Unsafe continuation';expect(()=>validateAnswers(definition([safety,s]),c)).toThrow();
 });
 it('requires marker answers for the exact marker IDs and validates each value',()=>{
  const c=context(),s=step('02');s.config.repeatBy='01';s.config.answer={kind:'number',min:0,max:10,integer:true};
  const markers=step('01');markers.config.answer={kind:'list',min:1,max:8,unique:true,item:{kind:'object',minFilled:1,fields:[{key:'id',required:true,field:{kind:'text',min:1,max:60}}]}};
  c.answers={'01':[{id:'m1'}],'02':{m1:5}};expect(()=>validateAnswers(definition([markers,s]),c,true)).not.toThrow();
  c.answers['02']={m2:5};expect(()=>validateAnswers(definition([markers,s]),c,true)).toThrow();
 });
});
