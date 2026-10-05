-- Additive domain only. Runtime remains denied until reviewed feature/RLS grants.
CREATE TABLE app.therapeutic_approaches (
 id uuid PRIMARY KEY,code text NOT NULL UNIQUE,name text NOT NULL
);
CREATE TABLE app.therapeutic_goals (
 id uuid PRIMARY KEY,code text NOT NULL UNIQUE,name text NOT NULL UNIQUE
);
CREATE TABLE app.therapeutic_topics (
 id uuid PRIMARY KEY,code text NOT NULL UNIQUE,name text NOT NULL UNIQUE
);
CREATE TABLE app.tools (
 id uuid PRIMARY KEY,code text NOT NULL UNIQUE,slug text NOT NULL UNIQUE,name text NOT NULL,
 category text NOT NULL CHECK(category IN ('SELF_GUIDED','THERAPEUTIC')),
 usage_level text NOT NULL CHECK(usage_level IN ('SELF_GUIDED','CLINICIAN_ASSIGNED','CLINICIAN_SUPERVISED')),
 owner_type text NOT NULL CHECK(owner_type IN ('PLATFORM','PSYCHOLOGIST')),
 owner_id uuid REFERENCES app.psychologist_profiles(user_id),
 status text NOT NULL CHECK(status IN ('DRAFT','IN_REVIEW','PUBLISHED','ARCHIVED')),
 estimated_duration text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((owner_type='PLATFORM' AND owner_id IS NULL) OR (owner_type='PSYCHOLOGIST' AND owner_id IS NOT NULL)),
 CHECK((category='SELF_GUIDED')=(usage_level='SELF_GUIDED'))
);
CREATE TABLE app.tool_versions (
 id uuid PRIMARY KEY,tool_id uuid NOT NULL REFERENCES app.tools(id),version text NOT NULL,
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN ('DRAFT','IN_REVIEW','PUBLISHED','ARCHIVED')),
 definition jsonb NOT NULL CHECK(jsonb_typeof(definition)='object'),content_hash text NOT NULL,
 published_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tool_id,version),UNIQUE(id,tool_id)
);
CREATE TABLE app.tool_steps (
 id uuid PRIMARY KEY,tool_version_id uuid NOT NULL REFERENCES app.tool_versions(id),key text NOT NULL,
 type text NOT NULL,title text NOT NULL,description text NOT NULL,required boolean NOT NULL,
 display_order integer NOT NULL CHECK(display_order>=0),config jsonb NOT NULL CHECK(jsonb_typeof(config)='object'),
 condition jsonb CHECK(condition IS NULL OR jsonb_typeof(condition)='object'),
 UNIQUE(tool_version_id,key),UNIQUE(tool_version_id,display_order),UNIQUE(id,tool_version_id)
);
CREATE TABLE app.tool_approaches (tool_id uuid NOT NULL REFERENCES app.tools(id),approach_id uuid NOT NULL REFERENCES app.therapeutic_approaches(id),PRIMARY KEY(tool_id,approach_id));
CREATE TABLE app.tool_goals (tool_id uuid NOT NULL REFERENCES app.tools(id),goal_id uuid NOT NULL REFERENCES app.therapeutic_goals(id),PRIMARY KEY(tool_id,goal_id));
CREATE TABLE app.tool_topics (tool_id uuid NOT NULL REFERENCES app.tools(id),topic_id uuid NOT NULL REFERENCES app.therapeutic_topics(id),PRIMARY KEY(tool_id,topic_id));
CREATE TABLE app.tool_beta_access (
 psychologist_id uuid PRIMARY KEY REFERENCES app.psychologist_profiles(user_id),enabled boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.patient_tool_assignments (
 id uuid PRIMARY KEY,patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
 relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),tool_version_id uuid NOT NULL REFERENCES app.tool_versions(id),
 custom_instruction_encrypted jsonb,config_encrypted jsonb NOT NULL CHECK(jsonb_typeof(config_encrypted)='object'),
 available_from timestamptz NOT NULL DEFAULT now(),available_until timestamptz,allow_reuse boolean NOT NULL DEFAULT true,
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','COMPLETED','CANCELLED','EXPIRED')),
 idempotency_key uuid NOT NULL,request_encrypted jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(psychologist_id,idempotency_key),UNIQUE(id,patient_id,tool_version_id),
 CHECK(available_until IS NULL OR available_until>available_from)
);
CREATE TABLE app.tool_sessions (
 id uuid PRIMARY KEY,patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
 assignment_id uuid,tool_version_id uuid NOT NULL REFERENCES app.tool_versions(id),
 source_emotional_record_id uuid REFERENCES app.emotional_records(id),
 artifact_version_id uuid,
 config_snapshot_encrypted jsonb NOT NULL CHECK(jsonb_typeof(config_snapshot_encrypted)='object'),
 status text NOT NULL DEFAULT 'IN_PROGRESS' CHECK(status IN ('IN_PROGRESS','COMPLETED','ABANDONED')),
 phase text NOT NULL DEFAULT 'MAIN',revision integer NOT NULL DEFAULT 0 CHECK(revision>=0),
 idempotency_key uuid NOT NULL,request_encrypted jsonb NOT NULL,
 started_at timestamptz NOT NULL DEFAULT now(),last_saved_at timestamptz NOT NULL DEFAULT now(),completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(patient_id,idempotency_key),UNIQUE(id,tool_version_id),UNIQUE(id,patient_id),
 FOREIGN KEY(assignment_id,patient_id,tool_version_id) REFERENCES app.patient_tool_assignments(id,patient_id,tool_version_id),
 CHECK((status='COMPLETED')=(completed_at IS NOT NULL))
);
CREATE TABLE app.tool_answers (
 id uuid PRIMARY KEY,session_id uuid NOT NULL,tool_version_id uuid NOT NULL,step_id uuid NOT NULL,
 value_encrypted jsonb NOT NULL CHECK(jsonb_typeof(value_encrypted)='object'),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(session_id,step_id),
 FOREIGN KEY(session_id,tool_version_id) REFERENCES app.tool_sessions(id,tool_version_id),
 FOREIGN KEY(step_id,tool_version_id) REFERENCES app.tool_steps(id,tool_version_id)
);
CREATE TABLE app.tool_session_mutations (
 session_id uuid NOT NULL REFERENCES app.tool_sessions(id),idempotency_key uuid NOT NULL,
 request_encrypted jsonb NOT NULL CHECK(jsonb_typeof(request_encrypted)='object'),result_revision integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(session_id,idempotency_key)
);
CREATE TABLE app.tool_feedback (
 id uuid PRIMARY KEY,session_id uuid NOT NULL REFERENCES app.tool_sessions(id),actor_user_id uuid NOT NULL REFERENCES app.users(id),
 role text NOT NULL CHECK(role IN ('PATIENT','PSYCHOLOGIST')),
 rating text NOT NULL CHECK(rating IN ('USEFUL','PARTIALLY_USEFUL','NOT_USEFUL','EASY','NEUTRAL','DIFFICULT')),
 comment_encrypted jsonb,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(session_id,actor_user_id),
 CHECK((role='PATIENT' AND rating IN ('EASY','NEUTRAL','DIFFICULT')) OR (role='PSYCHOLOGIST' AND rating IN ('USEFUL','PARTIALLY_USEFUL','NOT_USEFUL')))
);
CREATE TABLE app.tool_artifacts (
 id uuid PRIMARY KEY,patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),tool_id uuid NOT NULL REFERENCES app.tools(id),
 status text NOT NULL DEFAULT 'ACTIVE' CHECK(status IN ('ACTIVE','ARCHIVED')),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),UNIQUE(id,patient_id)
);
CREATE TABLE app.tool_artifact_versions (
 id uuid PRIMARY KEY,artifact_id uuid NOT NULL,patient_id uuid NOT NULL,session_id uuid NOT NULL UNIQUE,
 version integer NOT NULL CHECK(version>0),created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(artifact_id,version),
 FOREIGN KEY(artifact_id,patient_id) REFERENCES app.tool_artifacts(id,patient_id),
 FOREIGN KEY(session_id,patient_id) REFERENCES app.tool_sessions(id,patient_id)
);
ALTER TABLE app.tool_sessions ADD CONSTRAINT tool_session_artifact_version FOREIGN KEY(artifact_version_id) REFERENCES app.tool_artifact_versions(id);
CREATE INDEX tool_assignments_patient ON app.patient_tool_assignments(patient_id,created_at DESC,id DESC);
CREATE INDEX tool_assignments_psychologist ON app.patient_tool_assignments(psychologist_id,patient_id,created_at DESC);
CREATE INDEX tool_sessions_patient ON app.tool_sessions(patient_id,started_at DESC,id DESC);
CREATE INDEX tool_sessions_assignment ON app.tool_sessions(assignment_id,status);
CREATE INDEX tool_answers_session ON app.tool_answers(session_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['therapeutic_approaches','therapeutic_goals','therapeutic_topics','tools','tool_versions','tool_steps','tool_approaches','tool_goals','tool_topics','tool_beta_access','patient_tool_assignments','tool_sessions','tool_answers','tool_session_mutations','tool_feedback','tool_artifacts','tool_artifact_versions'] LOOP
  EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE app.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY migration_owner ON app.%I TO acolira_migrator USING(true) WITH CHECK(true)',t);
 END LOOP;
END $$;
