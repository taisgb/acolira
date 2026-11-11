import { describe,it,expect } from 'vitest';
import { feedbackRevealRequestSchema,feedbackSummarySchema } from '../../src/modules/feedback/contracts.js';
import { loggerOptions } from '../../src/infrastructure/logger.js';
import { loadConfig } from '../../src/config/env.js';
import pino from 'pino';
import { Writable } from 'node:stream';

describe('admin feedback contracts',()=>{
 it('requires a trimmed 10-200 character reason and rejects extra fields',()=>{
  expect(feedbackRevealRequestSchema.safeParse({reason:'Investigar chamado 123'}).success).toBe(true);
  for(const body of [{},{reason:'curto'},{reason:'   curto    '},{reason:'x'.repeat(201)},{reason:'Motivo válido aqui',extra:1}])expect(feedbackRevealRequestSchema.safeParse(body).success).toBe(false);
 });
 it('the summary contract cannot carry free text or the author id',()=>{
  expect(Object.keys(feedbackSummarySchema.shape)).not.toEqual(expect.arrayContaining(['message']));
  expect(Object.keys(feedbackSummarySchema.shape)).not.toContain('userId');
  expect(feedbackSummarySchema.safeParse({id:'0199ac11-1000-7000-8000-000000000099',userRole:'PATIENT',category:'BUG',hasMessage:true,route:null,clientVersion:null,contactAllowed:false,status:'NEW',createdAt:'2026-10-07T18:00:00.000Z',updatedAt:'2026-10-07T18:00:00.000Z',message:'x'}).success).toBe(false);
 });
 it('request/error serializers never emit the body, reason or error message',()=>{
  const lines:string[]=[];const stream=new Writable({write(c,_e,cb){lines.push(String(c));cb();}});
  const log=pino({...loggerOptions(loadConfig({NODE_ENV:'test',LOG_LEVEL:'info',DATABASE_URL:'postgresql://localhost/x'}))},stream);
  log.info({req:{body:{reason:'motivo secreto do admin'},url:'/x'},err:new Error('texto clínico do relato')},'request');
  const out=lines.join('');expect(out).not.toContain('motivo secreto');expect(out).not.toContain('texto clínico');
 });
});
