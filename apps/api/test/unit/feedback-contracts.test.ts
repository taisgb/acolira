import { describe,it,expect } from 'vitest';
import { feedbackRevealRequestSchema,feedbackSummarySchema } from '../../src/modules/feedback/contracts.js';
import { loggerOptions } from '../../src/infrastructure/logger.js';
import { loadConfig } from '../../src/config/env.js';
import pino from 'pino';
import { Writable } from 'node:stream';

describe('admin feedback contracts',()=>{
 it('accepts the predefined codes; justification is optional except for OTHER',()=>{
  for(const reasonCode of ['AUTHOR_SUPPORT','BUG_INVESTIGATION','SECURITY_OR_ABUSE','DATA_SUBJECT_REQUEST']){
   expect(feedbackRevealRequestSchema.safeParse({reasonCode}).success).toBe(true);
   expect(feedbackRevealRequestSchema.safeParse({reasonCode,justification:'  Chamado 123 aberto  '}).data?.justification).toBe('Chamado 123 aberto');
  }
  expect(feedbackRevealRequestSchema.safeParse({reasonCode:'OTHER',justification:'Investigar chamado 123'}).success).toBe(true);
 });
 it('rejects OTHER without justification, bad lengths, unknown codes, the legacy field and extras',()=>{
  const bad=[{},{reasonCode:'OTHER'},{reasonCode:'OTHER',justification:'curto'},{reasonCode:'OTHER',justification:'   curto    '},{reasonCode:'AUTHOR_SUPPORT',justification:''},{reasonCode:'AUTHOR_SUPPORT',justification:'curto'},{reasonCode:'AUTHOR_SUPPORT',justification:'x'.repeat(201)},{reasonCode:'NOPE'},{reasonCode:'author_support'},{reason:'Investigar chamado 123'},{reasonCode:'AUTHOR_SUPPORT',reason:'Investigar chamado 123'},{reasonCode:'AUTHOR_SUPPORT',extra:1}];
  for(const body of bad)expect(feedbackRevealRequestSchema.safeParse(body).success,JSON.stringify(body)).toBe(false);
 });
 it('the summary contract cannot carry free text or the author id',()=>{
  expect(Object.keys(feedbackSummarySchema.shape)).not.toEqual(expect.arrayContaining(['message']));
  expect(Object.keys(feedbackSummarySchema.shape)).not.toContain('userId');
  expect(feedbackSummarySchema.safeParse({id:'0199ac11-1000-7000-8000-000000000099',userRole:'PATIENT',category:'BUG',hasMessage:true,route:null,clientVersion:null,contactAllowed:false,status:'NEW',createdAt:'2026-10-07T18:00:00.000Z',updatedAt:'2026-10-07T18:00:00.000Z',message:'x'}).success).toBe(false);
 });
 it('request/error serializers never emit the body, reason, justification or error message',()=>{
  const lines:string[]=[];const stream=new Writable({write(c,_e,cb){lines.push(String(c));cb();}});
  const log=pino({...loggerOptions(loadConfig({NODE_ENV:'test',LOG_LEVEL:'info',DATABASE_URL:'postgresql://localhost/x'}))},stream);
  log.info({req:{body:{reasonCode:'OTHER',justification:'justificativa secreta do admin'},url:'/x'},err:new Error('texto clínico do relato')},'request');
  const out=lines.join('');expect(out).not.toContain('justificativa secreta');expect(out).not.toContain('texto clínico');
 });
});
