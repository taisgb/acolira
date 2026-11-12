import type pg from 'pg';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errorResponses } from '../auth/contracts.js';
import { isValidTimeZone } from '../care/home-focus-rules.js';
import { withIdentity } from '../../infrastructure/database/transaction.js';
import { authenticatedIdentity as identity, type Identity } from '../../security/authentication.js';
import { authorize } from '../../security/policies.js';
import { AppError } from '../../shared/errors.js';

const SHAPE = /^(?:UTC|[A-Z][A-Za-z]+(?:\/[A-Za-z0-9_+-]+){1,2})$/;
/** Nome IANA Area/Local ou 'UTC'. Rejeita abreviações, offsets e Etc/*; o banco aplica a mesma regra de forma definitiva. */
export function isIanaTimeZoneName(value: string): boolean {
  return value.length <= 64 && SHAPE.test(value) && !/^(?:Etc|SystemV|posix|right)\//.test(value) && isValidTimeZone(value);
}
export const ianaTimeZone = z.string().max(64).refine(isIanaTimeZoneName, 'Invalid IANA time zone');
export const timeZoneSource = z.enum(['DEVICE', 'MANUAL']);
export const timeZoneBody = z.strictObject({ timeZone: ianaTimeZone, source: timeZoneSource });
export const timeZoneView = z.strictObject({ timeZone: z.string().nullable(), source: timeZoneSource.nullable() });

/** Violação de validação no banco (22023) vira 400; ausência de ator ativo (42501) vira 403. */
function mapError(error: unknown): never {
  const code = (error as { code?: string }).code;
  if (code === '22023') throw new AppError('VALIDATION_ERROR', 400);
  if (code === '42501') throw new AppError('ACCESS_DENIED', 403);
  throw error;
}

export class UserTimeZoneService {
  constructor(private readonly pool: pg.Pool) {}
  async set(actor: Identity, input: z.infer<typeof timeZoneBody>) {
    authorize('time-zone.own', actor);
    try {
      return await withIdentity(this.pool, actor, async c => {
        const row = (await c.query<{ time_zone: string | null; time_zone_source: 'DEVICE' | 'MANUAL' | null }>(
          'SELECT time_zone,time_zone_source FROM care_api.set_own_time_zone($1,$2)', [input.timeZone, input.source])).rows[0]!;
        return { timeZone: row.time_zone, source: row.time_zone_source };
      });
    } catch (error) { return mapError(error); }
  }
  async clear(actor: Identity): Promise<void> {
    authorize('time-zone.own', actor);
    try { await withIdentity(this.pool, actor, c => c.query('SELECT care_api.clear_own_time_zone()')); }
    catch (error) { mapError(error); }
  }
}

export function timeZoneRoutes(instance: FastifyInstance, service: () => { timeZones: UserTimeZoneService }): void {
  const app = instance.withTypeProvider<ZodTypeProvider>();
  app.put('/api/v1/me/time-zone', {
    config: { rateLimit: { max: 12, timeWindow: '10 minutes' } },
    schema: { tags: ['Users'], summary: 'Set own IANA time zone; DEVICE never overrides a MANUAL choice. Returns the resulting state', body: timeZoneBody, response: { 200: timeZoneView, ...errorResponses } },
  }, async req => service().timeZones.set(identity(req), req.body));
  app.delete('/api/v1/me/time-zone', {
    config: { rateLimit: { max: 10, timeWindow: '10 minutes' } },
    schema: { tags: ['Users'], summary: 'Return to automatic time zone (clears the stored value; the device reports it again)', response: { 204: z.null(), ...errorResponses } },
  }, async (req, reply) => { await service().timeZones.clear(identity(req)); return reply.code(204).send(null); });
}
