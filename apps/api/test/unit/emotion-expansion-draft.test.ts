import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import current from '../../catalog/emotions-v0.23.json' with {type:'json'};
import catalog from '../../catalog/emotions-v0.43.json' with {type:'json'};
import draft from '../../catalog/drafts/emotions-expansion-82.draft.json' with {type:'json'};
import additions from '../../catalog/emotions-v0.43-additions.json' with {type:'json'};
import previous from '../../catalog/drafts/0043-unapproved/superseded-120/emotions-v0.43-additions.json' with {type:'json'};
import { emotionView } from '../../src/modules/care/contracts.js';
import { catalogEtag } from '../../src/modules/emotions/cache.js';

const view=(groups:typeof current)=>groups.map(e=>({id:e.id,code:e.code,name:e.name,valence:e.valence,displayOrder:e.order,
 variants:e.variants.map(v=>({id:v.id,code:v.code,name:v.name,displayOrder:v.order}))}));

describe('archived pre-approval draft and current variable-count contracts',()=>{
 it('preserves the archived pre-approval snapshot and 38 excluded identities',()=>{
  expect(draft.status).toBe('DRAFT_PENDING_PROFESSIONAL_REVIEW');
  expect(draft.published).toBe(false);
  expect(draft.operationalVariantCount).toBe(72);
  expect(draft.proposedVariantCount).toBe(82);
  expect(draft.requiredDefinitionCount).toBe(94);
  expect(draft.reactivationRequiresSemanticConfirmation).toBe(true);
  expect(draft.additions).toEqual(additions);
  expect(draft.excludedCandidates).toHaveLength(38);
  const selected=new Set(additions.map(v=>v.id));
  expect(draft.excludedCandidates).toEqual(previous.filter(v=>!selected.has(v.id)));
  expect(draft.excludedCandidates.filter(v=>v.previous_order!==null)).toHaveLength(6);
  expect(draft.expectedCounts).toEqual(Object.fromEntries(catalog.map(e=>[e.code,e.variants.length])));
 });
 it('accepts variable counts through the existing API contract and updates the ETag deterministically',()=>{
  const before=view(current),after=view(catalog);
  for(const group of after) expect(emotionView.safeParse(group).success).toBe(true);
  expect(catalogEtag(after)).not.toBe(catalogEtag(before));
  expect(catalogEtag(after)).toBe(catalogEtag(view(catalog)));
 });
 it('keeps SQL draft manifests aligned with ten additions and an 82-item seed',async()=>{
  const extract=(sql:string,tag:string)=>{
   const marker=`$${tag}$`,start=sql.indexOf(marker),end=sql.indexOf(marker,start+marker.length);
   expect(start).toBeGreaterThanOrEqual(0);expect(end).toBeGreaterThan(start);
   return JSON.parse(sql.slice(start+marker.length,end));
  };
  for(const direction of ['up','down']){
   const sql=await readFile(new URL(`../../catalog/drafts/0043-unapproved/0043_emotion_catalog_expansion.${direction}.sql`,import.meta.url),'utf8');
   expect(extract(sql,'additions')).toEqual(additions);
   if(direction==='up'){
    expect(extract(sql,'catalog')).toEqual(catalog);
    expect(extract(sql,'baseline')).toEqual(current);
    expect(sql).toContain('jsonb_array_length(b->');
    expect(sql).not.toContain('HAVING count(v.id)<>10');
    expect(sql).toContain('<>82');
   }
  }
 });
});
