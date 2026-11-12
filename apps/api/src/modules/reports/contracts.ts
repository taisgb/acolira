import { z } from 'zod';
import { analyticsQueryFields,validPeriodSelection } from '../analytics/contracts.js';
export const reportQuery=z.strictObject({...analyticsQueryFields,mode:z.enum(['FULL','SESSION']).optional()}).refine(validPeriodSelection,{message:'Informe days ou from e to, nunca ambos.'});
export type ReportQuery=z.infer<typeof reportQuery>;
