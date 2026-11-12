-- Refuse destructive rollback after welcome events have been queued or delivered.
-- Retain the irreversible audit fact that the onboarding message was emitted.
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM care_private.mail_outbox WHERE kind='welcome') THEN
   RAISE EXCEPTION 'Cannot roll back onboarding mail: welcome jobs exist';
 END IF;
END $$;
DROP FUNCTION care_api.verify_email_with_welcome(text,uuid,text,jsonb,text);
DROP FUNCTION care_api.queue_welcome_mail(uuid,text,jsonb,text);
DROP INDEX care_private.care_mail_one_welcome_per_user;
ALTER TABLE care_private.mail_outbox DROP CONSTRAINT mail_outbox_kind_check;
ALTER TABLE care_private.mail_outbox
 ADD CONSTRAINT mail_outbox_kind_check CHECK (kind IN ('verify-email','invitation'));
-- Restore migration 0029's invitation-aware validity predicate.
CREATE OR REPLACE FUNCTION care_private.mail_valid(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM care_private.mail_outbox j JOIN app.users u ON u.id=j.user_id
 WHERE j.id=p_id AND u.status='ACTIVE' AND (
 (j.kind='verify-email' AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email_verified_at IS NULL AND EXISTS(SELECT 1 FROM auth_private.email_verification_tokens t WHERE t.user_id=u.id AND t.token_hash=j.token_hash AND t.used_at IS NULL AND t.expires_at>now())) OR
 (j.kind='invitation' AND EXISTS(SELECT 1 FROM app.invitations i WHERE i.id=j.invitation_id AND i.token_hash=j.token_hash AND i.status='PENDING' AND i.expires_at>now() AND ((i.invitation_type='PATIENT' AND i.psychologist_id=u.id AND app.psychologist_has_access(u.id)) OR (i.invitation_type='BETA' AND i.administrator_id=u.id AND u.role='ADMIN'))))))
$$;
CREATE OR REPLACE FUNCTION care_api.prepare_mail(p_id uuid,p_claim uuid,p_email text,p_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.mail_outbox%ROWTYPE; recipient text;
BEGIN
 SELECT * INTO j FROM care_private.mail_outbox WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS NULL OR j.claim_id IS DISTINCT FROM p_claim OR j.status<>'PENDING' OR j.lease_until<=now() THEN RETURN false; END IF;
 IF j.kind='verify-email' THEN SELECT email INTO recipient FROM app.users WHERE id=j.user_id;
 ELSE SELECT email INTO recipient FROM app.invitations WHERE id=j.invitation_id; END IF;
 IF j.expires_at<=now() OR NOT care_private.mail_valid(j.id) OR p_hash IS DISTINCT FROM j.token_hash OR p_email IS DISTINCT FROM recipient THEN
 UPDATE care_private.mail_outbox SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL WHERE id=j.id;RETURN false;
 END IF;
 RETURN true;
END $$;
