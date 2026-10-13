import {uuid,text,integer,boolean,timestamp,jsonb,pgSchema} from 'drizzle-orm/pg-core';
const app=pgSchema('app');
// SQL migrations define composite FKs, indexes, checks, FORCE RLS and grants. Never use schema push.
export const therapeuticApproaches=app.table('therapeutic_approaches',{
 id:uuid('id').primaryKey(),
 code:text('code').notNull(),
 name:text('name').notNull(),
}).enableRLS();
export const therapeuticGoals=app.table('therapeutic_goals',{
 id:uuid('id').primaryKey(),
 code:text('code').notNull(),
 name:text('name').notNull(),
}).enableRLS();
export const therapeuticTopics=app.table('therapeutic_topics',{
 id:uuid('id').primaryKey(),
 code:text('code').notNull(),
 name:text('name').notNull(),
}).enableRLS();
export const tools=app.table('tools',{
 id:uuid('id').primaryKey(),
 code:text('code').notNull(),
 slug:text('slug').notNull(),
 name:text('name').notNull(),
 category:text('category').notNull(),
 usageLevel:text('usage_level').notNull(),
 ownerType:text('owner_type').notNull(),
 ownerId:uuid('owner_id'),
 status:text('status').notNull(),
 estimatedDuration:text('estimated_duration').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolVersions=app.table('tool_versions',{
 id:uuid('id').primaryKey(),
 toolId:uuid('tool_id').notNull(),
 version:text('version').notNull(),
 status:text('status').notNull(),
 definition:jsonb('definition').notNull(),
 contentHash:text('content_hash').notNull(),
 publishedAt:timestamp('published_at',{withTimezone:true}),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolSteps=app.table('tool_steps',{
 id:uuid('id').primaryKey(),
 toolVersionId:uuid('tool_version_id').notNull(),
 key:text('key').notNull(),
 type:text('type').notNull(),
 title:text('title').notNull(),
 description:text('description').notNull(),
 required:boolean('required').notNull(),
 displayOrder:integer('display_order').notNull(),
 config:jsonb('config').notNull(),
 condition:jsonb('condition'),
}).enableRLS();
export const toolApproaches=app.table('tool_approaches',{
 toolId:uuid('tool_id').notNull(),
 approachId:uuid('approach_id').notNull(),
}).enableRLS();
export const toolGoals=app.table('tool_goals',{
 toolId:uuid('tool_id').notNull(),
 goalId:uuid('goal_id').notNull(),
}).enableRLS();
export const toolTopics=app.table('tool_topics',{
 toolId:uuid('tool_id').notNull(),
 topicId:uuid('topic_id').notNull(),
}).enableRLS();
export const toolBetaAccess=app.table('tool_beta_access',{
 psychologistId:uuid('psychologist_id').primaryKey(),
 enabled:boolean('enabled').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const patientToolAssignments=app.table('patient_tool_assignments',{
 id:uuid('id').primaryKey(),
 patientId:uuid('patient_id').notNull(),
 psychologistId:uuid('psychologist_id').notNull(),
 relationshipId:uuid('relationship_id').notNull(),
 toolVersionId:uuid('tool_version_id').notNull(),
 customInstructionEncrypted:jsonb('custom_instruction_encrypted'),
 configEncrypted:jsonb('config_encrypted').notNull(),
 availableFrom:timestamp('available_from',{withTimezone:true}).notNull(),
 availableUntil:timestamp('available_until',{withTimezone:true}),
 allowReuse:boolean('allow_reuse').notNull(),
 status:text('status').notNull(),
 idempotencyKey:uuid('idempotency_key').notNull(),
 requestEncrypted:jsonb('request_encrypted').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolSessions=app.table('tool_sessions',{
 id:uuid('id').primaryKey(),
 patientId:uuid('patient_id').notNull(),
 assignmentId:uuid('assignment_id'),
 toolVersionId:uuid('tool_version_id').notNull(),
 sourceEmotionalRecordId:uuid('source_emotional_record_id'),
 artifactVersionId:uuid('artifact_version_id'),
 configSnapshotEncrypted:jsonb('config_snapshot_encrypted').notNull(),
 draftEncrypted:jsonb('draft_encrypted'),
 status:text('status').notNull(),
 phase:text('phase').notNull(),
 revision:integer('revision').notNull(),
 idempotencyKey:uuid('idempotency_key').notNull(),
 requestEncrypted:jsonb('request_encrypted').notNull(),
 startedAt:timestamp('started_at',{withTimezone:true}).notNull(),
 lastSavedAt:timestamp('last_saved_at',{withTimezone:true}).notNull(),
 completedAt:timestamp('completed_at',{withTimezone:true}),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolAnswers=app.table('tool_answers',{
 id:uuid('id').primaryKey(),
 sessionId:uuid('session_id').notNull(),
 toolVersionId:uuid('tool_version_id').notNull(),
 stepId:uuid('step_id').notNull(),
 valueEncrypted:jsonb('value_encrypted').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolSessionMutations=app.table('tool_session_mutations',{
 sessionId:uuid('session_id').notNull(),
 idempotencyKey:uuid('idempotency_key').notNull(),
 requestEncrypted:jsonb('request_encrypted').notNull(),
 resultRevision:integer('result_revision').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolFeedback=app.table('tool_feedback',{
 id:uuid('id').primaryKey(),
 sessionId:uuid('session_id').notNull(),
 actorUserId:uuid('actor_user_id').notNull(),
 role:text('role').notNull(),
 rating:text('rating').notNull(),
 commentEncrypted:jsonb('comment_encrypted'),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolArtifacts=app.table('tool_artifacts',{
 id:uuid('id').primaryKey(),
 patientId:uuid('patient_id').notNull(),
 toolId:uuid('tool_id').notNull(),
 status:text('status').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
 updatedAt:timestamp('updated_at',{withTimezone:true}).notNull(),
}).enableRLS();
export const toolArtifactVersions=app.table('tool_artifact_versions',{
 id:uuid('id').primaryKey(),
 artifactId:uuid('artifact_id').notNull(),
 patientId:uuid('patient_id').notNull(),
 sessionId:uuid('session_id').notNull(),
 version:integer('version').notNull(),
 createdAt:timestamp('created_at',{withTimezone:true}).notNull(),
}).enableRLS();
