import { z } from 'zod';
const day=z.iso.date();
// `days` (1–366): janela montada pelo servidor no calendário do paciente; `from`/`to` explícitos seguem aceitos (apps antigos).
export const MAX_PERIOD_DAYS=366;
export const analyticsQueryFields={from:day.optional(),to:day.optional(),days:z.coerce.number().int().min(1).max(MAX_PERIOD_DAYS).optional(),emotionId:z.uuid().optional()};
export const validPeriodSelection=(q:{from?:string|undefined;to?:string|undefined;days?:number|undefined})=>q.days!==undefined?q.from===undefined&&q.to===undefined:q.from!==undefined&&q.to!==undefined;
export const analyticsQuery=z.strictObject(analyticsQueryFields).refine(validPeriodSelection,{message:'Informe days ou from e to, nunca ambos.'});
export type AnalyticsQuery=z.infer<typeof analyticsQuery>;
const count=z.number().int().nonnegative();
const mean=z.number().min(1).max(5).nullable();
const date=z.iso.datetime();
const window=z.strictObject({from:date,to:date,timezone:z.string(),days:count,effectiveFrom:date.nullable(),historyComplete:z.boolean(),periodComplete:z.boolean()});
export const frequency=z.strictObject({emotionId:z.uuid(),code:z.string().nullable(),name:z.string().nullable(),count,percentage:z.number().min(0).max(100),meanIntensity:mean,medianIntensity:mean.optional(),minIntensity:z.number().int().min(1).max(5).nullable().optional(),maxIntensity:z.number().int().min(1).max(5).nullable().optional()});
export const summary=z.strictObject({dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA']),recordCount:count,daysWithRecords:count,meanIntensity:mean,lastRecordedAt:date.nullable(),frequencies:z.array(frequency)});
const daily=z.strictObject({date:day,coverage:z.enum(['AVAILABLE','PARTIAL_HISTORY','OUTSIDE_SHARED_HISTORY','IN_PROGRESS']),recordCount:count,meanIntensity:mean});
const qualityView=z.strictObject({recordCount:count,completeAccessibleDays:count,daysWithRecords:count,coveragePercentage:z.number().min(0).max(100).nullable(),daysWithoutRecords:z.array(day),partialDays:count,minimumRecords:count,minimumDays:count,sufficientForPatterns:z.boolean()});
export const basicView=z.strictObject({patientId:z.uuid(),relationshipId:z.uuid(),interpretation:z.literal('DESCRIPTIVE_ONLY'),window,summary,daily:z.array(daily),quality:qualityView,emotionDays:z.array(z.strictObject({date:day,emotionId:z.uuid(),name:z.string().nullable(),recordCount:count,medianIntensity:mean})),contextCounts:z.array(z.strictObject({tag:z.string(),recordCount:count}))});
const advancedStats=summary.extend({intensityStandardDeviation:z.number().min(0).nullable()});
export const taxonomyView=z.strictObject({
 dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA','PARTIAL_CLASSIFICATION']),recordCount:count,withoutVariantCount:count,
 variantFrequencies:z.array(z.strictObject({emotionId:z.uuid(),emotionCode:z.string().nullable(),emotionName:z.string().nullable(),emotionVariantId:z.uuid(),code:z.string().nullable(),name:z.string().nullable(),recordCount:count,
  percentageOfRecords:z.number().min(0).max(100),percentageWithinEmotion:z.number().min(0).max(100),meanIntensity:mean})),
 valenceDistribution:z.array(z.strictObject({valence:z.enum(['POSITIVE','NEGATIVE','UNCLASSIFIED']),recordCount:count,percentage:z.number().min(0).max(100).nullable(),meanIntensity:mean})),
});
export const advancedView=basicView.extend({
 timeline:z.array(frequency.extend({days:z.array(daily.omit({recordCount:true}).extend({recordCount:count}))})),
 patterns:z.strictObject({status:z.enum(['AVAILABLE','INSUFFICIENT_DATA']),timezone:z.string(),heatmap:z.array(z.strictObject({weekday:z.number().int().min(0).max(6),hour:z.number().int().min(0).max(23),recordCount:count,meanIntensity:mean,accessibleOccurrences:count})),recurrences:z.array(z.strictObject({emotionId:z.uuid(),name:z.string().nullable(),recordCount:count,daysWithRecords:count}))}),
 insights:z.array(z.strictObject({id:z.string(),rule:z.string(),text:z.string(),sampleSize:count,days:count})),
 contexts:z.array(z.strictObject({tag:z.string(),recordCount:count,daysWithRecords:count,meanIntensity:mean,status:z.enum(['AVAILABLE','INSUFFICIENT_DATA']),frequencies:z.array(frequency)})).nullable(),
 contextCoverage:z.strictObject({recordsWithSharedTags:count,totalRecords:count,minimumRecords:count}).nullable(),
 preparation:z.strictObject({activities:z.array(z.strictObject({status:z.string(),count})),sampleSize:count,insights:z.array(z.string()),questions:z.array(z.string()),limitations:z.array(z.string())}).nullable(),
 taxonomy:taxonomyView,
 variability:z.strictObject({status:z.enum(['AVAILABLE','INSUFFICIENT_DATA']),method:z.literal('POPULATION_STANDARD_DEVIATION'),minimumRecords:z.literal(2),intensityStandardDeviation:z.number().min(0).nullable()}),
 previous:z.strictObject({window,summary:advancedStats}),
 comparison:z.strictObject({status:z.enum(['COMPARABLE','PARTIAL_HISTORY','INCOMPLETE_PERIOD','INSUFFICIENT_DATA']),minimumRecordsPerPeriod:z.literal(2),recordCountDelta:z.number().int().nullable(),meanIntensityDelta:z.number().nullable(),emotionShareChanges:z.array(z.strictObject({emotionId:z.uuid(),percentagePointDelta:z.number()}))}),
 anxiety:z.strictObject({dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA','PARTIAL_CLASSIFICATION']),emotionCode:z.literal('ANXIETY'),recordCount:count,percentage:z.number().min(0).max(100).nullable(),meanIntensity:mean,unclassifiedRecords:count}),
});

// Visão geral: apenas contagens e frequências, sem análises premium.
export const overviewView=z.object({patientId:z.uuid(),relationshipId:z.uuid(),interpretation:z.literal("DESCRIPTIVE_ONLY"),window,summary:z.object({dataStatus:z.enum(["HAS_RECORDS","INSUFFICIENT_DATA"]),recordCount:count,lastRecordedAt:date.nullable(),frequencies:z.array(z.object({emotionId:z.uuid(),code:z.string().nullable(),name:z.string().nullable(),count,percentage:z.number().min(0).max(100)}))}),daily:z.array(z.object({date:day,coverage:z.enum(["AVAILABLE","PARTIAL_HISTORY","OUTSIDE_SHARED_HISTORY","IN_PROGRESS"]),recordCount:count}))});
