import type { FastifyInstance } from 'fastify';
import { AppError } from '../../shared/errors.js';
import type { CareServices } from './services.js';
import { invitationsRoutes } from '../invitations/routes.js';
import { usersRoutes } from '../users/routes.js';
import { emotionsRoutes } from '../emotions/routes.js';
import { relationshipsRoutes } from '../relationships/routes.js';
import { emotionalRecordsRoutes } from '../emotional-records/routes.js';
import { careRoutes as professionalCareRoutes } from './professional-routes.js';
/** Compatibility composition: domain routes receive only their required services. */
export function careRoutes(instance: FastifyInstance, care: CareServices | undefined): void {
  const service = () => { if (!care) throw new AppError('CARE_UNAVAILABLE', 503); return care; };
  invitationsRoutes(instance, service);
  usersRoutes(instance, service);
  emotionsRoutes(instance, service);
  relationshipsRoutes(instance, service);
  emotionalRecordsRoutes(instance, service);
  professionalCareRoutes(instance, service);
}
