import { pgSchema, text, timestamp, uuid } from 'drizzle-orm/pg-core';
const appSchema = pgSchema('app');
export const users = appSchema.table('users', {
  id: uuid('id').primaryKey(), email: text('email').notNull(),
  role: text('role').$type<'PATIENT'|'PSYCHOLOGIST'|'ADMIN'>().notNull(),
  status: text('status').$type<'ACTIVE'|'BLOCKED'>().notNull(),
  displayName: text('display_name').notNull(), emailVerifiedAt: timestamp('email_verified_at', { withTimezone:true }),
  timeZone: text('time_zone'), timeZoneSource: text('time_zone_source').$type<'DEVICE'|'MANUAL'>(),
  createdAt: timestamp('created_at', { withTimezone:true }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone:true }).notNull(),
});
export const sessions = appSchema.table('sessions', {
  id: uuid('id').primaryKey(), userId: uuid('user_id').notNull(),
  createdAt: timestamp('created_at', { withTimezone:true }).notNull(),
  expiresAt: timestamp('expires_at', { withTimezone:true }).notNull(),
  revokedAt: timestamp('revoked_at', { withTimezone:true }),
});
