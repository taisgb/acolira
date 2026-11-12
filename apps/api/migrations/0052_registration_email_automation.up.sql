-- Acolira: automated signup verification + one welcome email per verified account.
-- Existing encrypted care mail outbox, claims, delivery, RLS and retry logic are reused.
-- Apply strictly after 0051 with acolira_migrator through the official migration runner.

-- The existing check was defined by migration 0022, and the invitation relationship
-- check already permits a kind with invitation_id IS NULL.
ALTER TABLE care_private.mail_outbox DROP CONSTRAINT mail_outbox_kind_check;
ALTER TABLE care_private.mail_outbox
 ADD CONSTRAINT mail_outbox_kind_check CHECK (kind IN ('verify-email','invitation','welcome'));

-- One welcome event per account for life, including when the worker retries or
-- the user repeats an email-verification request.
CREATE UNIQUE INDEX care_mail_one_welcome_per_user
 ON care_private.mail_outbox (user_id) WHERE kind='welcome';

-- All eligibility checks happen with privileges of the migrator-owned function.
-- The runtime role cannot insert into the private outbox directly.
CREATE FUNCTION care_api.queue_welcome_mail(
  p_job uuid, p_marker_hash text, p_payload jsonb, p_recipient text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE;
BEGIN
  IF NOT (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')) THEN
    RETURN false;
  END IF;
  IF p_job IS NULL OR p_marker_hash IS NULL OR p_marker_hash !~ '^[a-f0-9]{64}$'
     OR p_payload IS NULL OR jsonb_typeof(p_payload)<>'object' THEN
    RETURN false;
  END IF;
  SELECT * INTO u FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
  IF NOT FOUND OR u.status<>'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST')
     OR u.role IS DISTINCT FROM app.current_app_role()
     OR u.email_verified_at IS NULL OR u.email IS DISTINCT FROM p_recipient THEN
    RETURN false;
  END IF;
  -- Idempotency by user, not by delivery job UUID.
  IF EXISTS(SELECT 1 FROM care_private.mail_outbox
            WHERE user_id=u.id AND kind='welcome') THEN
    RETURN true;
  END IF;
  INSERT INTO care_private.mail_outbox
     (id,user_id,kind,token_hash,payload_encrypted,expires_at)
  VALUES(p_job,u.id,'welcome',p_marker_hash,p_payload,now()+interval '7 days')
  ON CONFLICT DO NOTHING;
  RETURN EXISTS(SELECT 1 FROM care_private.mail_outbox
                WHERE user_id=u.id AND kind='welcome');
END $$;

-- A successfully consumed verification token and the welcome event commit together.
-- Invalid, reused and expired tokens never enqueue welcome.
CREATE FUNCTION care_api.verify_email_with_welcome(
  p_verification_hash text, p_job uuid, p_marker_hash text,
  p_payload jsonb, p_recipient text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT care_api.verify_email(p_verification_hash) THEN
    RETURN false;
  END IF;
  IF NOT care_api.queue_welcome_mail(p_job,p_marker_hash,p_payload,p_recipient) THEN
    RAISE EXCEPTION 'Welcome queue unavailable' USING ERRCODE='42501';
  END IF;
  RETURN true;
END $$;

-- Extend the current invitation-aware validity check (migration 0029).
CREATE OR REPLACE FUNCTION care_private.mail_valid(p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(
  SELECT 1 FROM care_private.mail_outbox j
   JOIN app.users u ON u.id=j.user_id
  WHERE j.id=p_id AND u.status='ACTIVE' AND (
    (j.kind='verify-email'
      AND u.role IN ('PATIENT','PSYCHOLOGIST') AND u.email_verified_at IS NULL
      AND EXISTS(SELECT 1 FROM auth_private.email_verification_tokens t
        WHERE t.user_id=u.id AND t.token_hash=j.token_hash
          AND t.used_at IS NULL AND t.expires_at>now()))
    OR
    (j.kind='invitation' AND EXISTS(SELECT 1 FROM app.invitations i
      WHERE i.id=j.invitation_id AND i.token_hash=j.token_hash
        AND i.status='PENDING' AND i.expires_at>now() AND (
          (i.invitation_type='PATIENT' AND i.psychologist_id=u.id AND app.psychologist_has_access(u.id))
          OR (i.invitation_type='BETA' AND i.administrator_id=u.id AND u.role='ADMIN')
        )))
    OR
    (j.kind='welcome' AND u.role IN ('PATIENT','PSYCHOLOGIST')
     AND u.email_verified_at IS NOT NULL AND j.invitation_id IS NULL)
  ))
$$;

-- For welcome messages, the recipient is the current account email;
-- invitations still use the invitation recipient, never the sender's address.
CREATE OR REPLACE FUNCTION care_api.prepare_mail(
  p_id uuid,p_claim uuid,p_email text,p_hash text
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE j care_private.mail_outbox%ROWTYPE; recipient text;
BEGIN
 SELECT * INTO j FROM care_private.mail_outbox WHERE id=p_id FOR UPDATE;
 IF NOT FOUND OR p_claim IS NULL OR j.claim_id IS NULL OR j.claim_id IS DISTINCT FROM p_claim
    OR j.status<>'PENDING' OR j.lease_until<=now() THEN RETURN false; END IF;
 IF j.kind IN ('verify-email','welcome') THEN
   SELECT email INTO recipient FROM app.users WHERE id=j.user_id;
 ELSE
   SELECT email INTO recipient FROM app.invitations WHERE id=j.invitation_id;
 END IF;
 IF j.expires_at<=now() OR NOT care_private.mail_valid(j.id)
    OR p_hash IS DISTINCT FROM j.token_hash OR p_email IS DISTINCT FROM recipient THEN
   UPDATE care_private.mail_outbox
      SET status='CANCELED',payload_encrypted=NULL,claim_id=NULL,lease_until=NULL
    WHERE id=j.id;
   RETURN false;
 END IF;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION care_api.queue_welcome_mail(uuid,text,jsonb,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION care_api.verify_email_with_welcome(text,uuid,text,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.queue_welcome_mail(uuid,text,jsonb,text) TO acolira_app;
GRANT EXECUTE ON FUNCTION care_api.verify_email_with_welcome(text,uuid,text,jsonb,text) TO acolira_app;
