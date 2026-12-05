import { sql } from 'drizzle-orm';
import { pgSchema,uuid,text,varchar,integer,smallint,boolean,timestamp,jsonb,unique,check,foreignKey,index,doublePrecision,primaryKey } from 'drizzle-orm/pg-core';
export const appSchema=pgSchema('app');
export const emotionValence=appSchema.enum('emotion_valence',['POSITIVE','NEGATIVE']);
const created=()=>timestamp('created_at',{withTimezone:true}).notNull().defaultNow();
const updated=()=>timestamp('updated_at',{withTimezone:true}).notNull().defaultNow();
export const patientProfiles=appSchema.table('patient_profiles',{userId:uuid('user_id').primaryKey(),createdAt:created()}).enableRLS();
export const emotions=appSchema.table('emotions',{
 id:uuid('id').primaryKey(),code:text('code').notNull().unique(),name:text('name').notNull(),valence:emotionValence('valence').notNull(),
 displayOrder:integer('display_order').notNull(),isActive:boolean('is_active').notNull().default(true),createdAt:created(),updatedAt:updated(),
}).enableRLS();
export const emotionVariants=appSchema.table('emotion_variants',{
 id:uuid('id').primaryKey(),emotionId:uuid('emotion_id').notNull().references(()=>emotions.id),code:varchar('code',{length:80}).notNull(),name:varchar('name',{length:120}).notNull(),
 displayOrder:integer('display_order').notNull(),isActive:boolean('is_active').notNull().default(true),createdAt:created(),updatedAt:updated(),
},t=>[unique().on(t.emotionId,t.code),unique().on(t.id,t.emotionId),check('variant_order',sql`${t.displayOrder}>0`)]).enableRLS();
export const emotionalRecords=appSchema.table('emotional_records',{
 id:uuid('id').primaryKey(),clientGeneratedId:uuid('client_generated_id'),version:integer('version').notNull().default(1),patientId:uuid('patient_id').notNull().references(()=>patientProfiles.userId),emotionId:uuid('emotion_id').notNull().references(()=>emotions.id),
 emotionVariantId:uuid('emotion_variant_id'),intensity:smallint('intensity').notNull(),occurredAt:timestamp('occurred_at',{withTimezone:true}).notNull(),
 contextEncrypted:jsonb('context_encrypted'),createdAt:created(),updatedAt:updated(),deletedAt:timestamp('deleted_at',{withTimezone:true}),
},t=>[
 unique('emotional_client_unique').on(t.patientId,t.clientGeneratedId),
 check('emotional_version',sql`${t.version}>0`),
 foreignKey({name:'record_variant_parent',columns:[t.emotionVariantId,t.emotionId],foreignColumns:[emotionVariants.id,emotionVariants.emotionId]}),
 check('record_intensity',sql`${t.intensity} BETWEEN 1 AND 5`),
 check('record_uuid_v7',sql`substring(${t.id}::text,15,1)='7'`),
 check('record_occurrence',sql`${t.occurredAt}>='0001-01-01 UTC' AND ${t.occurredAt}<=now()+interval '5 minutes'`),
 check('record_context',sql`${t.contextEncrypted} IS NULL OR jsonb_typeof(${t.contextEncrypted})='object'`),
 index('records_patient_time').on(t.patientId,t.occurredAt.desc(),t.id.desc()).where(sql`${t.deletedAt} IS NULL`),
]).enableRLS();
// SQL migrations remain authoritative for FORCE RLS, policies, grants and guard triggers; never use schema push.
export const sessionItems=appSchema.table('session_items',{
 id:uuid('id').primaryKey(),patientId:uuid('patient_id').notNull().references(()=>patientProfiles.userId),clientGeneratedId:uuid('client_generated_id'),
 type:text('type').$type<'TEXT'|'AUDIO'>().notNull(),textContentEncrypted:jsonb('text_content_encrypted'),audioStorageKey:text('audio_storage_key').unique(),
 audioDurationSeconds:doublePrecision('audio_duration_seconds'),audioExpiredAt:timestamp('audio_expired_at',{withTimezone:true}),audioLegalHold:boolean('audio_legal_hold').notNull().default(false),audioSizeBytes:integer('audio_size_bytes'),
 authoredAt:timestamp('authored_at',{withTimezone:true}).notNull().defaultNow(),version:integer('version').notNull().default(1),
 createdAt:created(),updatedAt:updated(),deletedAt:timestamp('deleted_at',{withTimezone:true}),
},t=>[unique('session_client_unique').on(t.patientId,t.clientGeneratedId),check('session_version',sql`${t.version}>0`)]).enableRLS();
export const syncOperations=appSchema.table('sync_operations',{
 patientId:uuid('patient_id').notNull().references(()=>patientProfiles.userId),dedupeKey:text('dedupe_key').notNull(),operationId:uuid('operation_id'),
 resourceType:text('resource_type').$type<'EMOTIONAL_RECORD'|'SESSION_ITEM'>().notNull(),action:text('action').$type<'CREATE'|'UPDATE'|'DELETE'>().notNull(),
 clientGeneratedId:uuid('client_generated_id'),resourceId:uuid('resource_id').notNull(),requestEncrypted:jsonb('request_encrypted').notNull(),createdAt:created(),
},t=>[primaryKey({columns:[t.patientId,t.dedupeKey]}),unique().on(t.patientId,t.operationId)]).enableRLS();
