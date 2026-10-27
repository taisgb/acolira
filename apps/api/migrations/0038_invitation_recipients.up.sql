-- Preserve all attempts. Unknown historical cancellation times remain unknown.
ALTER TABLE app.invitations ADD COLUMN updated_at timestamptz;
ALTER TABLE app.invitations ADD COLUMN accepted_patient_id uuid REFERENCES app.users(id);
UPDATE app.invitations i SET accepted_patient_id=u.id FROM app.users u
WHERE i.status='ACCEPTED' AND i.email=u.email AND u.role='PATIENT' AND i.invitation_type='PATIENT';
GRANT SELECT(updated_at) ON app.invitations TO acolira_app;
CREATE INDEX invitations_recipient_latest ON app.invitations(psychologist_id,(lower(btrim(email))),created_at DESC,id DESC);
CREATE FUNCTION care_private.track_invitation_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='INSERT' THEN NEW.updated_at:=NEW.created_at;
 ELSIF NEW.status IS DISTINCT FROM OLD.status THEN NEW.updated_at:=clock_timestamp(); END IF;
 IF NEW.invitation_type='PATIENT' AND NEW.status='ACCEPTED' AND NEW.accepted_patient_id IS NULL THEN
  SELECT id INTO NEW.accepted_patient_id FROM app.users WHERE email=NEW.email AND role='PATIENT';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION care_private.track_invitation_change() FROM PUBLIC;
CREATE TRIGGER invitation_change BEFORE INSERT OR UPDATE OF status ON app.invitations FOR EACH ROW EXECUTE FUNCTION care_private.track_invitation_change();
-- Scoped lookup: does not reveal accounts without an owned invitation and active link.
CREATE FUNCTION care_api.invitation_active_patient(p_email text) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT r.patient_id FROM app.psychologist_patient_relationships r JOIN app.users u ON u.id=r.patient_id
 WHERE app.is_active_actor('PSYCHOLOGIST') AND r.psychologist_id=app.current_user_id() AND r.status='ACTIVE'
 AND EXISTS(SELECT 1 FROM app.invitations i WHERE i.psychologist_id=app.current_user_id() AND i.email=lower(btrim(p_email))
   AND (i.accepted_patient_id=r.patient_id OR u.email=i.email))
 ORDER BY r.started_at DESC,r.id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION care_api.invitation_active_patient(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.invitation_active_patient(text) TO acolira_app;
CREATE OR REPLACE FUNCTION care_api.create_invitation(p_id uuid,p_email text,p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); lim integer;
BEGIN
  p_email:=lower(btrim(p_email));
  PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
  IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=uid AND email_verified_at IS NOT NULL) THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF NOT app.psychologist_has_access(uid) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  IF care_api.invitation_active_patient(p_email) IS NOT NULL OR EXISTS(SELECT 1 FROM app.users u JOIN app.psychologist_patient_relationships r ON r.patient_id=u.id WHERE u.email=p_email AND r.psychologist_id=uid AND r.status IN ('ACTIVE','PENDING')) THEN RETURN jsonb_build_object('code','RELATIONSHIP_ALREADY_ACTIVE'); END IF;
  IF EXISTS(SELECT 1 FROM app.invitations WHERE psychologist_id=uid AND email=p_email AND status='PENDING' AND expires_at>now()) THEN RETURN jsonb_build_object('code','INVITATION_ALREADY_PENDING'); END IF;
  SELECT billing_private.patient_limit(uid) INTO lim;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=uid AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES(p_id,uid,p_email,p_hash,now()+interval '7 days');
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'INVITATION_CREATED','invitation',p_id);
  RETURN jsonb_build_object('id',p_id);
END $$;
