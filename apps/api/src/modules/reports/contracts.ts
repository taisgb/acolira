import { z } from 'zod';
import { analyticsQuery } from '../analytics/contracts.js';
export const reportQuery=analyticsQuery.extend({mode:z.enum(['FULL','SESSION']).optional()});
export type ReportQuery=z.infer<typeof reportQuery>;
