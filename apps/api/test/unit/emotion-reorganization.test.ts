import {describe,it,expect} from 'vitest';
import next from '../../catalog/emotions-v0.46.json' with {type:'json'};
import previous from '../../catalog/emotions-v0.43.json' with {type:'json'};
import mapping from '../../catalog/emotions-v0.46-mapping.json' with {type:'json'};
import {psychoeducationForActive} from '../../src/modules/emotions/psychoeducation.js';
describe('approved 84-choice consolidation',()=>{
 it('preserves untouched identities and retains a flat, distinct catalog',()=>{
  expect(next).toHaveLength(12);expect(next.flatMap(e=>e.variants)).toHaveLength(84);
  expect(next.some(e=>e.code==='RELIEF')).toBe(false);
  expect(next.find(e=>e.code==='AFFECTION')!.variants.map(v=>v.name)).toEqual(['Amor','Paixão','Carinho','Ternura','Admiração']);
  for(const old of previous.filter(e=>e.code!=='RELIEF')){
   const current=next.find(e=>e.id===old.id)!;
   expect(current.variants.slice(0,old.variants.length)).toEqual(old.variants);
  }
  const ids=next.flatMap(e=>[e.id,...e.variants.map(v=>v.id)]);expect(new Set(ids).size).toBe(96);
  for(const e of next)expect(new Set(e.variants.map(v=>v.name)).size).toBe(e.variants.length);
  expect(next.find(e=>e.code==='TRANQUILITY')!.variants.map(v=>v.name)).toEqual(['Calma','Serenidade','Equilíbrio','Relaxamento','Quietude','Segurança','Alívio','Descompressão','Conforto']);
 });
 it('documents all legacy relief equivalents without reusing any old variant identity',()=>{
  expect(mapping.mappings).toHaveLength(6);expect(mapping.neverRewriteRecords).toBe(true);
  for(const m of mapping.mappings){expect(m.selectableVariantId).not.toBe(m.historicalVariantId);expect(next.find(e=>e.code==='TRANQUILITY')!.variants.some(v=>v.id===m.selectableVariantId)).toBe(true);}
 });
 it('serves 96 matching explanations only for active identities, and still supports the old release',()=>{
  const result=psychoeducationForActive(next);expect(result.version).toBe('psychoeducation-pt-BR-3.0.0');expect(result.entries).toHaveLength(96);
  for(const e of next)for(const v of e.variants)expect(result.entries.find(x=>x.emotionId===e.id&&x.variantId===v.id)?.name).toBe(v.name);
  expect(result.entries.some(e=>e.emotionId===mapping.historicalFamilyId)).toBe(false);
  expect(psychoeducationForActive(previous).entries).toHaveLength(94);
 });
});
