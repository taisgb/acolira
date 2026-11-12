import type { Identity } from './authentication.js';
import { AppError } from '../shared/errors.js';

const permissions = {
  'account.manage': ['PATIENT','PSYCHOLOGIST'],
  'account.export': ['PATIENT','PSYCHOLOGIST'],
  'tools.catalog.self': ['PATIENT'],
  'tools.catalog.therapeutic': ['PSYCHOLOGIST'],
  'tools.assign': ['PSYCHOLOGIST'],
  'tools.execute': ['PATIENT'],
  'tools.read': ['PATIENT','PSYCHOLOGIST'],
  'tools.feedback': ['PATIENT','PSYCHOLOGIST'],
  'feedback.submit': ['PATIENT','PSYCHOLOGIST'],
  'reports.export': ['PSYCHOLOGIST'],
  'analytics.read': ['PSYCHOLOGIST'],
  'admin.manage': ['ADMIN'],
  'session.authenticate': ['PATIENT','PSYCHOLOGIST','ADMIN'],
  'session.create': ['PATIENT','PSYCHOLOGIST'],
  'session.manage': ['PATIENT','PSYCHOLOGIST','ADMIN'],
  'profile.read': ['PATIENT','PSYCHOLOGIST','ADMIN'],
  'time-zone.own': ['PATIENT','PSYCHOLOGIST'],
  'profile.update': ['PATIENT','PSYCHOLOGIST','ADMIN'],
  'verification.manage': ['PATIENT','PSYCHOLOGIST'],
  'emotions.read': ['PATIENT','PSYCHOLOGIST'],
  'records.own': ['PATIENT'],
  'clinical.read': ['PSYCHOLOGIST'],
  'invitation.manage': ['PSYCHOLOGIST'],
  'invitation.accept': ['PATIENT'],
  'relationship.manage': ['PATIENT','PSYCHOLOGIST'],
  'consent.manage': ['PATIENT'],
  'billing.manage': ['PSYCHOLOGIST'],
  'session-items.write': ['PATIENT'],
  'session-items.read': ['PATIENT'],
  'session-items.read.shared': ['PSYCHOLOGIST'],
} as const satisfies Record<string, readonly Identity['role'][]>;
export type Action = keyof typeof permissions;
export function permits(action: Action, identity: Identity): boolean {
  return (permissions[action] as readonly string[]).includes(identity.role);
}
export function authorize(action: Action, identity: Identity, ownerId: string = identity.userId): void {
  if (ownerId !== identity.userId) throw new AppError('RESOURCE_NOT_FOUND', 404);
  if (!permits(action, identity)) throw new AppError('ACCESS_DENIED', 403);
}
