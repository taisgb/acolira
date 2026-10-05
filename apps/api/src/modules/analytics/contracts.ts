import { z } from 'zod';
const day=z.iso.date();
export const analyticsQuery=z.strictObject({from:day,to:day});
export type AnalyticsQuery=z.infer<typeof analyticsQuery>;
const count=z.number().int().nonnegative();
const mean=z.number().min(1).max(5).nullable();
const date=z.iso.datetime();
const window=z.strictObject({from:date,to:date,timezone:z.literal('UTC'),days:count,effectiveFrom:date.nullable(),historyComplete:z.boolean(),periodComplete:z.boolean()});
export const frequency=z.strictObject({emotionId:z.uuid(),code:z.string().nullable(),name:z.string().nullable(),count,percentage:z.number().min(0).max(100),meanIntensity:mean});
export const summary=z.strictObject({dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA']),recordCount:count,daysWithRecords:count,meanIntensity:mean,lastRecordedAt:date.nullable(),frequencies:z.array(frequency)});
const daily=z.strictObject({date:day,coverage:z.enum(['AVAILABLE','PARTIAL_HISTORY','OUTSIDE_SHARED_HISTORY','IN_PROGRESS']),recordCount:count,meanIntensity:mean});
export const basicView=z.strictObject({patientId:z.uuid(),relationshipId:z.uuid(),interpretation:z.literal('DESCRIPTIVE_ONLY'),window,summary,daily:z.array(daily)});
const advancedStats=summary.extend({intensityStandardDeviation:z.number().min(0).nullable()});
export const taxonomyView=z.strictObject({
 dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA','PARTIAL_CLASSIFICATION']),recordCount:count,withoutVariantCount:count,
 variantFrequencies:z.array(z.strictObject({emotionId:z.uuid(),emotionCode:z.string().nullable(),emotionName:z.string().nullable(),emotionVariantId:z.uuid(),code:z.string().nullable(),name:z.string().nullable(),recordCount:count,
  percentageOfRecords:z.number().min(0).max(100),percentageWithinEmotion:z.number().min(0).max(100),meanIntensity:mean})),
 valenceDistribution:z.array(z.strictObject({valence:z.enum(['POSITIVE','NEGATIVE','UNCLASSIFIED']),recordCount:count,percentage:z.number().min(0).max(100).nullable(),meanIntensity:mean})),
});
export const advancedView=basicView.extend({
 taxonomy:taxonomyView,
 variability:z.strictObject({status:z.enum(['AVAILABLE','INSUFFICIENT_DATA']),method:z.literal('POPULATION_STANDARD_DEVIATION'),minimumRecords:z.literal(2),intensityStandardDeviation:z.number().min(0).nullable()}),
 previous:z.strictObject({window,summary:advancedStats}),
 comparison:z.strictObject({status:z.enum(['COMPARABLE','PARTIAL_HISTORY','INCOMPLETE_PERIOD','INSUFFICIENT_DATA']),minimumRecordsPerPeriod:z.literal(2),recordCountDelta:z.number().int().nullable(),meanIntensityDelta:z.number().nullable(),emotionShareChanges:z.array(z.strictObject({emotionId:z.uuid(),percentagePointDelta:z.number()}))}),
 anxiety:z.strictObject({dataStatus:z.enum(['HAS_RECORDS','INSUFFICIENT_DATA','PARTIAL_CLASSIFICATION']),emotionCode:z.literal('ANXIETY'),recordCount:count,percentage:z.number().min(0).max(100).nullable(),meanIntensity:mean,unclassifiedRecords:count}),
});
