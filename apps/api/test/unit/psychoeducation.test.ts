import { describe, expect, it } from 'vitest';
import baseline from '../../catalog/emotions-v0.23.json' with { type: 'json' };
import operational from '../../catalog/emotions-v0.43.json' with { type: 'json' };
import additions from '../../catalog/emotions-v0.43-additions.json' with { type: 'json' };
import approvedSnapshot from '../../catalog/psychoeducation-v2.pt-BR.json' with { type: 'json' };
import { permits } from '../../src/security/policies.js';
import { disabledPsychoeducation, psychoeducationEnabled, psychoeducationForActive } from '../../src/modules/emotions/psychoeducation.js';

const asActive=(catalog:typeof operational)=>catalog.map(g=>({id:g.id,variants:g.variants.map(v=>({id:v.id}))}));
describe('Patient psychoeducation — authenticated, published, active catalog only', () => {
 it('denies professional and administrative access and is disabled by default', () => {
  const id='01996c00-0000-7000-8000-000000000001';
  expect(permits('records.own',{userId:id,role:'PATIENT'})).toBe(true);
  expect(permits('records.own',{userId:id,role:'PSYCHOLOGIST'})).toBe(false);
  expect(permits('records.own',{userId:id,role:'ADMIN'})).toBe(false);
  expect(psychoeducationEnabled({})).toBe(false);
  expect(psychoeducationEnabled({ACOLIRA_PSYCHOEDUCATION_ENABLED:'TRUE'})).toBe(false);
  expect(psychoeducationEnabled({ACOLIRA_PSYCHOEDUCATION_ENABLED:'true',NODE_ENV:'production'})).toBe(true);
  expect(disabledPsychoeducation()).toEqual({enabled:false,version:null,entries:[]});
 });
 it('publishes 12 parents and 82 variations only when the DB reports all as active', () => {
  const response=psychoeducationForActive(asActive(operational));
  expect(response.enabled).toBe(true);
  expect(response.entries).toHaveLength(94);
  expect(response.version).toBe('psychoeducation-pt-BR-2.0.0');
  expect(response.entries.filter(e=>e.kind==='MAIN_EMOTION')).toHaveLength(12);
  expect(response.entries.filter(e=>e.kind==='VARIANT')).toHaveLength(82);
  expect(approvedSnapshot.entries).toHaveLength(94);
  for(const item of additions)expect(response.entries.some(e=>e.variantId===item.id)).toBe(true);
  for(const entry of response.entries) {
   expect(Object.keys(entry).sort()).toEqual(['differentiation','emotionId','everydayExample','expandedDescription','kind','name','reflectionPrompt','shortDescription','variantId'].sort());
  }
 });
 it('does not expose the ten new variants to a database still at 72 or after a rollback', () => {
  const response=psychoeducationForActive(asActive(baseline));
  expect(response.entries).toHaveLength(84);
  expect(response.entries.filter(e=>e.kind==='VARIANT')).toHaveLength(72);
  expect(response.entries.every(e=>!additions.some(v=>v.id===e.variantId))).toBe(true);
 });
 it('honors deactivation and does not reveal unknown ids',()=>{
  const first=operational[0]!;
  const response=psychoeducationForActive([{id:first.id,variants:[{id:first.variants[0]!.id}]}]);
  expect(response.entries.map(e=>e.name)).toEqual([first.name,first.variants[0]!.name]);
  expect(psychoeducationForActive([]).entries).toEqual([]);
  expect(psychoeducationForActive([{id:'unknown',variants:[]}]).entries).toEqual([]);
 });
});
