import { describe,it,expect } from 'vitest';
import { catalogEtag,matchesEtag } from '../../src/modules/emotions/cache.js';
import { recordCreate,recordUpdate } from '../../src/modules/care/contracts.js';
describe('catalog HTTP validators and record contracts',()=>{
 it('matches weak and strong validators, lists and wildcard but not a different representation',()=>{
  const tag=catalogEtag([{code:'JOY',name:'Alegria'}]);
  for(const header of [tag,tag.slice(2),`"other", ${tag}`,'*'])expect(matchesEtag(header,tag)).toBe(true);
  for(const header of [undefined,'"wrong"',''])expect(matchesEtag(header,tag)).toBe(false);
  expect(catalogEtag([{code:'JOY',name:'Nova label'}])).not.toBe(tag);
 });
 it('accepts a nullable optional UUID variant without coupling it to intensity',()=>{
  const body={emotionId:'01996c00-0000-7000-8000-000000000005',intensity:3,occurredAt:'2026-01-01T00:00:00Z'};
  expect(recordCreate.safeParse(body).success).toBe(true);expect(recordCreate.safeParse({...body,emotionVariantId:null}).success).toBe(true);
  expect(recordCreate.safeParse({...body,emotionVariantId:'WORRY'}).success).toBe(false);expect(recordUpdate.safeParse({emotionVariantId:null}).success).toBe(true);expect(recordUpdate.safeParse({}).success).toBe(false);
 });
});
