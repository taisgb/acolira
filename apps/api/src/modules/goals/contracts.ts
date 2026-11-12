import { z } from 'zod';

/** Legacy numeric goals remain readable without migration or decryption changes. */
const goalFields = z.strictObject({
  title: z.string().trim().min(2).max(80),
  measurement: z.string().trim().min(2).max(300),
  unit: z.string().trim().max(40),
  baseline: z.number().min(-1000000).max(1000000).nullable(),
  target: z.number().min(-1000000).max(1000000).nullable(),
  trackingType: z.enum(['QUALITATIVE', 'QUANTITATIVE', 'FREQUENCY', 'ACTION', 'BEHAVIORAL']).optional(),
  guidance: z.string().trim().max(500).optional(),
  frequencyTarget: z.number().int().min(1).max(7).nullable().optional(),
  visual: z.enum(['MEDITATION', 'SLEEP', 'ACTIVITY', 'SELF_CARE', 'RELATIONSHIPS', 'STUDIES', 'OTHER']).optional(),
  startDate: z.iso.date().nullable().optional(),
  reviewDate: z.iso.date().nullable().optional(),
});

function validateDefinition(value: z.infer<typeof goalFields>, ctx: z.RefinementCtx) {
  const type = value.trackingType ?? 'QUANTITATIVE';
  if (type === 'QUANTITATIVE' && !value.unit) {
    ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Unidade é obrigatória para metas quantitativas.' });
  }
  if (type !== 'QUANTITATIVE' && (value.unit !== '' || value.baseline !== null || value.target !== null)) {
    ctx.addIssue({ code: 'custom', path: ['trackingType'], message: 'Metas sem medida quantitativa não possuem unidade nem valores numéricos.' });
  }
  if (type === 'FREQUENCY' && (value.frequencyTarget === null || value.frequencyTarget === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['frequencyTarget'], message: 'Informe quantos dias por semana serão acompanhados.' });
  }
  if (type !== 'FREQUENCY' && value.frequencyTarget != null) {
    ctx.addIssue({ code: 'custom', path: ['frequencyTarget'], message: 'A frequência semanal é exclusiva de metas por dias.' });
  }
  if (value.startDate && value.reviewDate && value.reviewDate < value.startDate) {
    ctx.addIssue({ code: 'custom', path: ['reviewDate'], message: 'A revisão não pode ocorrer antes do início.' });
  }
}

export const goalUpdate = goalFields.extend({expectedVersion:z.number().int().positive()}).superRefine(validateDefinition);
export const goalInput = goalFields.superRefine(validateDefinition);
export const goalStatus = z.strictObject({expectedVersion:z.number().int().positive(),status:z.enum(['ACTIVE','DECLINED','WITHDRAWN','COMPLETED'])});
export const goalCheckin = z.strictObject({
  date: z.iso.date(),
  /** Opcional: o servidor usa o fuso armazenado do paciente; este valor só vale se não houver nenhum. */
  timeZone: z.string().min(2).max(80).optional(),
  outcome: z.enum(['DONE','PARTIAL','NOT_DONE','NO_OPPORTUNITY']),
  note: z.string().trim().max(500).nullable().optional(),
});
export const goalMeasurementObservation = z.union([
  z.strictObject({value:z.number().min(-1000000).max(1000000)}),
  z.strictObject({kind:z.literal('QUALITATIVE'),outcome:z.enum(['PRACTICED','DIFFICULT','NOT_TODAY']),note:z.string().trim().max(500).nullable().optional()}),
]);
export const goalObservation = z.union([
  goalMeasurementObservation,
  z.strictObject({kind:z.literal('CHECKIN'),date:z.iso.date(),outcome:goalCheckin.shape.outcome,note:z.string().trim().max(500).nullable().optional()}),
]);
export const goalParams = z.strictObject({goalId:z.uuid()});
export const goalView = goalFields.extend({
  id:z.uuid(),patientId:z.uuid(),psychologistId:z.uuid(),
  status:z.enum(['PROPOSED','ACTIVE','DECLINED','WITHDRAWN','COMPLETED']),
  version:z.number().int().positive(),createdAt:z.iso.datetime(),acceptedAt:z.iso.datetime().nullable(),
  observations:z.array(z.union([
    z.strictObject({id:z.uuid(),value:z.number(),createdAt:z.iso.datetime()}),
    z.strictObject({id:z.uuid(),kind:z.literal('QUALITATIVE'),outcome:z.enum(['PRACTICED','DIFFICULT','NOT_TODAY']),note:z.string().nullable().optional(),createdAt:z.iso.datetime()}),
    z.strictObject({id:z.uuid(),kind:z.literal('CHECKIN'),date:z.iso.date(),outcome:goalCheckin.shape.outcome,note:z.string().nullable().optional(),createdAt:z.iso.datetime()}),
  ])),
}).superRefine(validateDefinition);

/** Encerramento definitivo somente para ação pontual efetivamente realizada. */
export function completesOneTimeAction(trackingType: string | undefined, outcome: z.infer<typeof goalCheckin>['outcome']): boolean {
  return trackingType === 'ACTION' && outcome === 'DONE';
}
