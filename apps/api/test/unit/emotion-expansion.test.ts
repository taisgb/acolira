import { describe, expect, it } from 'vitest';
import baseline from '../../catalog/emotions-v0.23.json' with {type:'json'};
import catalog from '../../catalog/emotions-v0.43.json' with {type:'json'};
import additions from '../../catalog/emotions-v0.43-additions.json' with {type:'json'};
import previous from '../../catalog/drafts/0043-unapproved/superseded-120/emotions-v0.43-additions.json' with {type:'json'};
import fixture from '../fixtures/drafts/emotions-v0.43-unapproved.json' with {type:'json'};

const selected=['Diversão','Encantamento','Prazer','Angústia','Pesar','Mágoa','Susto','Vergonha alheia','Desamparo','Não pertencimento'];
const counts:Record<string,number>={JOY:9,TRANQUILITY:6,ANXIETY:7,SADNESS:8,ANGER:6,FEAR:7,GUILT:6,FRUSTRATION:6,SHAME:7,LONELINESS:8,HOPE:6,RELIEF:6};

describe('approved 82-option taxonomy with variable family sizes',()=>{
 it('preserves all 72 original tuples with the exact variable distribution',()=>{
  expect(catalog).toEqual(fixture);
  expect(catalog).toHaveLength(12);
  for(const old of baseline){
   const group=catalog.find(e=>e.id===old.id)!;
   expect({...group,variants:group.variants.slice(0,6)}).toEqual(old);
   expect(group.variants).toHaveLength(counts[group.code]!);
   expect(group.variants.map(v=>v.order)).toEqual(Array.from({length:group.variants.length},(_,i)=>i+1));
   expect(new Set(group.variants.map(v=>v.code)).size).toBe(group.variants.length);
  }
  expect(catalog.flatMap(e=>e.variants)).toHaveLength(82);
  expect(new Set(catalog.flatMap(e=>e.variants.map(v=>v.id))).size).toBe(82);
 });
 it('selects exactly ten identities, preserving two historical and eight prepared UUIDs',()=>{
  expect(additions.map(v=>v.name).sort()).toEqual([...selected].sort());
  expect(additions.filter(v=>v.previous_order!==null).map(v=>v.name).sort()).toEqual(['Diversão','Pesar']);
  expect(additions.filter(v=>v.previous_order===null)).toHaveLength(8);
  for(const addition of additions){
   const old=previous.find(v=>v.id===addition.id)!;
   expect({...addition,order:old.order}).toEqual(old);
   const parent=catalog.find(e=>e.id===addition.emotion_id)!;
   expect(parent.variants.find(v=>v.id===addition.id)).toEqual({id:addition.id,code:addition.code,name:addition.name,order:addition.order});
   expect(catalog.some(e=>e.id===addition.id)).toBe(false);
  }
  const allIds=new Set(catalog.flatMap(e=>e.variants.map(v=>v.id)));
  for(const excluded of previous.filter(v=>!selected.includes(v.name)))expect(allIds.has(excluded.id)).toBe(false);
 });
});
