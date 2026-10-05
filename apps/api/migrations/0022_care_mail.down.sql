DO $$ BEGIN IF EXISTS(SELECT 1 FROM care_private.mail_outbox WHERE status='PENDING') THEN RAISE EXCEPTION 'Pending care mail exists; drain or preserve before rollback'; END IF; END $$;
DROP FUNCTION care_api.finish_mail(uuid,uuid,boolean);
DROP FUNCTION care_api.prepare_mail(uuid,uuid,text,text);
DROP FUNCTION care_api.claim_mail(uuid);
DROP FUNCTION care_private.mail_valid(uuid);
DROP FUNCTION care_api.issue_verification_mail(text,uuid,jsonb,text);
DROP FUNCTION care_api.create_invitation_mail(uuid,text,text,uuid,jsonb);
DROP TABLE care_private.mail_outbox;
GRANT EXECUTE ON FUNCTION care_api.issue_verification(text),care_api.create_invitation(uuid,text,text) TO acolira_app;
