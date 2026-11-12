import type { FastifyRequest } from 'fastify';
import { AppError } from '../shared/errors.js';

export type Identity = Readonly<{ userId: string; role: 'PATIENT' | 'PSYCHOLOGIST' | 'ADMIN'; sessionId?: string }>;
declare module 'fastify' {
  interface FastifyContextConfig { public?: boolean }
  interface FastifyRequest { identity: Identity | null; sessionId: string | null }
}

// Client headers/body never provide identity. The auth service verifies JWT + live session.
export async function requireAuthentication(request: FastifyRequest): Promise<void> {
  if (request.routeOptions.config.public === true) return;
  if (!request.identity) throw new AppError('AUTHENTICATION_REQUIRED', 401);
}

/** Return only the server-authenticated identity; never infer it from client input. */
export function authenticatedIdentity(request: FastifyRequest): Identity {
  if (!request.identity) throw new AppError('AUTHENTICATION_REQUIRED', 401);
  return request.identity;
}
