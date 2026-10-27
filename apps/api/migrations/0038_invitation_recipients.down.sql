DROP FUNCTION care_api.invitation_active_patient(text);
DROP TRIGGER invitation_change ON app.invitations;
DROP FUNCTION care_private.track_invitation_change();
DROP INDEX app.invitations_recipient_latest;
ALTER TABLE app.invitations DROP COLUMN updated_at, DROP COLUMN accepted_patient_id;
CREATE OR REPLACE FUNCTION care_api.create_invitation(p_id uuid,p_email text,p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); lim integer;
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
  IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=uid AND email_verified_at IS NOT NULL) THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF NOT app.psychologist_has_access(uid) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  SELECT billing_private.patient_limit(uid) INTO lim;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=uid AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES(p_id,uid,p_email,p_hash,now()+interval '7 days');
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'INVITATION_CREATED','invitation',p_id);
  RETURN jsonb_build_object('id',p_id);
END $$;
