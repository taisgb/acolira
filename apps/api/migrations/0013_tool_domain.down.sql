-- Rollback is limited to this new domain and refuses to discard executions.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM app.tool_sessions) OR EXISTS(SELECT 1 FROM app.patient_tool_assignments)
  OR EXISTS(SELECT 1 FROM app.tool_artifacts) THEN
  RAISE EXCEPTION 'Tool domain contains patient data; use a corrective forward migration';
 END IF;
END $$;
ALTER TABLE app.tool_sessions DROP CONSTRAINT tool_session_artifact_version;
DROP TABLE app.tool_artifact_versions,app.tool_artifacts,app.tool_feedback,app.tool_session_mutations,app.tool_answers,app.tool_sessions,app.patient_tool_assignments,app.tool_beta_access;
DROP TABLE app.tool_topics,app.tool_goals,app.tool_approaches,app.tool_steps,app.tool_versions,app.tools,app.therapeutic_topics,app.therapeutic_goals,app.therapeutic_approaches;
