import { z } from 'zod';
export const goalInput=z.strictObject({title:z.string().trim().min(2).max(80),measurement:z.string().trim().min(2).max(160),unit:z.string().trim().min(1).max(40),baseline:z.number().min(-1000000).max(1000000).nullable(),target:z.number().min(-1000000).max(1000000).nullable()});
export const goalStatus=z.strictObject({expectedVersion:z.number().int().positive(),status:z.enum(['ACTIVE','DECLINED','WITHDRAWN','COMPLETED'])});
export const goalObservation=z.strictObject({value:z.number().min(-1000000).max(1000000)});
export const goalParams=z.strictObject({goalId:z.uuid()});
export const goalView=goalInput.extend({id:z.uuid(),patientId:z.uuid(),psychologistId:z.uuid(),status:z.enum(['PROPOSED','ACTIVE','DECLINED','WITHDRAWN','COMPLETED']),version:z.number().int().positive(),createdAt:z.iso.datetime(),acceptedAt:z.iso.datetime().nullable(),observations:z.array(z.strictObject({id:z.uuid(),value:z.number(),createdAt:z.iso.datetime()}))});
