import { readdir, readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import baseline from '../../catalog/emotions-v0.23.json' with {type:'json'};
import catalog from '../../catalog/emotions-v0.43.json' with {type:'json'};
import operational from '../fixtures/official-emotions.json' with {type:'json'};
import additions from '../../catalog/emotions-v0.43-additions.json' with {type:'json'};

describe('operational catalog after reviewed 0043 migration',()=>{
 it('keeps the original 72 identities, names and order, adding exactly ten options',()=>{
  expect(operational).toEqual(catalog);
  expect(operational).toHaveLength(12);
  expect(operational.flatMap(e=>e.variants)).toHaveLength(82);
  for(const old of baseline){
   const group=operational.find(e=>e.id===old.id)!;
   expect({...group,variants:group.variants.slice(0,6)}).toEqual(old);
   expect(group.variants.map(v=>v.order)).toEqual(Array.from({length:group.variants.length},(_,i)=>i+1));
  }
  expect(additions).toHaveLength(10);
  expect(additions.filter(v=>v.previous_order!==null).map(v=>v.name).sort()).toEqual(['Diversão','Pesar']);
 });
 it('includes migration 0043 in discovery; archived draft stays outside the runner',async()=>{
  const files=await readdir(new URL('../../migrations/',import.meta.url));
  const discovered=files.filter(n=>/^\d{4}_[a-z0-9_]+\.up\.sql$/.test(n));
  expect(discovered).toContain('0043_emotion_catalog_expansion.up.sql');
  for(const direction of ['up','down']){
   const text=await readFile(new URL(`../../migrations/0043_emotion_catalog_expansion.${direction}.sql`,import.meta.url),'utf8');
   expect(text).toContain('app.emotion_variants');
   const archived=await readFile(new URL(`../../catalog/drafts/0043-unapproved/0043_emotion_catalog_expansion.${direction}.sql`,import.meta.url),'utf8');
   expect(archived).toContain('LOCK TABLE app.emotions');
   expect(text).toContain('LOCK TABLE app.emotions');
  }
 });
});
