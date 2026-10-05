import {z} from 'zod';
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const date=z.iso.datetime({offset:true}).nullable();
export const queueOverview=z.strictObject({
 sampledAt:z.iso.datetime({offset:true}),
 queues:z.array(z.strictObject({
  queue:z.enum(['PASSWORD_MAIL','ACCOUNT_MAIL','CARE_MAIL','BILLING_RECOVERY','STORAGE_CLEANUP']),
  total:count,pending:count,succeeded:count,canceled:count,expired:count,failed:count,review:count,
  inFlight:count,ready:count,scheduled:count,awaitingFinalization:count,expiredLeases:count,retrying:count,
  oldestPendingAt:date,oldestReadyAt:date,
 })).length(5),
});

export const workerStatus=z.strictObject({
 sampledAt:z.iso.datetime({offset:true}),offlineAfterSeconds:z.literal(60),total:count,needsAttention:count,
 items:z.array(z.strictObject({instanceId:z.uuid(),worker:z.enum(['PASSWORD_MAIL','ACCOUNT_MAIL','CARE_MAIL','BILLING_RECOVERY','STORAGE_CLEANUP']),
  enabled:z.boolean(),pollMs:z.number().int().min(1000).max(60000),stallAfterMs:z.number().int().min(120000).max(180000),
  registeredAt:z.iso.datetime({offset:true}),observedAt:z.iso.datetime({offset:true}),stoppedAt:date,lastStartedAt:date,lastFinishedAt:date,lastHealthyCycleAt:date,
  lastOutcome:z.enum(['OK','IDLE','RETRY','REVIEW','ERROR']).nullable(),state:z.enum(['STARTING','RUNNING','OK','IDLE','DEGRADED','STALLED','OFFLINE','DISABLED','STOPPED']),
 })),
});
