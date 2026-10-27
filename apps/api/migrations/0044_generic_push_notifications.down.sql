DROP TRIGGER queue_goal_push ON app.care_goals;
DROP TRIGGER queue_activity_push ON app.patient_tool_assignments;
DROP TRIGGER queue_invitation_push ON app.invitations;
DROP FUNCTION auth_api.assert_push_delivery_ready();
DROP FUNCTION auth_api.claim_push_notification();
DROP FUNCTION auth_api.finish_push_notification(uuid,text,text);
DROP FUNCTION auth_private.queue_generic_push();
DROP TABLE auth_private.push_outbox;