import {it,expect} from 'vitest';
import catalog from '../../catalog/library-v03.json' with {type:'json'};
import source from '../../catalog/library-v03.source.json' with {type:'json'};
import {definitionSchema} from '../../src/modules/tools/definition.js';
import {validateAnswers,validateAssignment,type EngineContext} from '../../src/modules/tools/engine.js';
const context=(answers:Record<string,unknown>={},config:Record<string,unknown>={}):EngineContext=>({answers,config,session:{phase:'MAIN'},artifact:{},emotionIds:new Set()});
it('preserves all 20 original tools and 168 source steps, including verbatim clinical copy',()=>{
 expect(catalog).toHaveLength(20);expect(catalog.filter(d=>d.category==='SELF_GUIDED')).toHaveLength(5);
 expect(catalog.reduce((n,d)=>n+d.steps.length,0)).toBe(168);
 for(const raw of catalog){const d=definitionSchema.parse(raw),original=source.tools.find(t=>t.code===d.code)!;
  expect(d.name).toBe(original.name);expect(d.description).toBe(original.description);expect(d.source.blocks).toEqual(original.sourceBlocks);
  expect(d.steps).toHaveLength(original.steps.length);
  for(const [i,s] of d.steps.entries()){const from=original.steps[i]!;expect([s.key,s.title,s.description,s.config.originalComponent,s.config.sourceLogic,s.config.requiredSource]).toEqual([from.key,from.title,from.description,from.component,from.logic,from.requiredSource]);}
 }
});
it('requires clinician-configured modes and does not include global modes',()=>{
 const d=definitionSchema.parse(catalog.find(d=>d.code==='TE-001'));
 expect(()=>validateAssignment(d,{},new Set())).toThrow();
 const config=validateAssignment(d,{modes:[{id:'personal-mode',label:'Minha parte'}]},new Set());
 expect(()=>validateAnswers(d,context({'04':['global-mode']},config))).toThrow();
 expect(()=>validateAnswers(d,context({'04':['personal-mode']},config))).not.toThrow();
});
it('blocks the opposite-action branch on yes or uncertainty',()=>{
 const d=definitionSchema.parse(catalog.find(d=>d.code==='DBT-002'));
 for(const answer of ['sim','nao-tenho-certeza'])expect(()=>validateAnswers(d,context({'05':answer,'07':'unsafe branch'}))).toThrow();
});
it('does not collect clinical text or create assignments for self-guided practices',()=>{
 for(const d of catalog.filter(d=>d.category==='SELF_GUIDED')){
  expect(d.assignmentFields).toEqual([]);expect(d.steps.filter(s=>s.config.answer!==null).every(s=>s.config.answer?.kind==='choice')).toBe(true);
 }
});
