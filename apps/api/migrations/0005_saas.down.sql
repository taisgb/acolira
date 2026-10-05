CREATE OR REPLACE FUNCTION care_private.create_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.role='PATIENT' THEN INSERT INTO app.patient_profiles(user_id,created_at) VALUES(NEW.id,NEW.created_at);
  ELSIF NEW.role='PSYCHOLOGIST' THEN INSERT INTO app.psychologist_profiles(user_id,created_at) VALUES(NEW.id,NEW.created_at); END IF;
  RETURN NEW;
END $$;
-- Restore phase 4 behavior before dropping SaaS objects. Disposable/local use only.
CREATE OR REPLACE FUNCTION app.psychologist_has_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM app.psychologist_profiles p JOIN app.users u ON u.id=p.user_id
 WHERE p.user_id=p_id AND p.trial_ends_at>now() AND u.status='ACTIVE' AND u.role='PSYCHOLOGIST' AND u.email_verified_at IS NOT NULL)
$$;
CREATE OR REPLACE FUNCTION care_api.ensure_trial(p_days integer,p_limit integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_days NOT BETWEEN 1 AND 365 OR p_limit NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  UPDATE app.psychologist_profiles p SET trial_started_at=u.created_at,trial_ends_at=u.created_at+make_interval(days=>p_days),patient_limit=p_limit
    FROM app.users u WHERE p.user_id=app.current_user_id() AND u.id=p.user_id AND p.trial_started_at IS NULL;
END $$;
CREATE OR REPLACE FUNCTION care_api.create_invitation(p_id uuid,p_email text,p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id(); lim integer;
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid FOR UPDATE;
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN jsonb_build_object('code','ACCESS_DENIED'); END IF;
  IF NOT EXISTS(SELECT 1 FROM app.users WHERE id=uid AND email_verified_at IS NOT NULL) THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF NOT app.psychologist_has_access(uid) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  SELECT patient_limit INTO lim FROM app.psychologist_profiles WHERE user_id=uid;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=uid AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  INSERT INTO app.invitations(id,psychologist_id,email,token_hash,expires_at) VALUES(p_id,uid,p_email,p_hash,now()+interval '7 days');
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'INVITATION_CREATED','invitation',p_id);
  RETURN jsonb_build_object('id',p_id);
END $$;
CREATE OR REPLACE FUNCTION care_api.accept_invitation(p_hash text,p_relationship uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE inv app.invitations%ROWTYPE; u app.users%ROWTYPE; psych uuid; lim integer;
BEGIN
  SELECT psychologist_id INTO psych FROM app.invitations WHERE token_hash=p_hash;
  IF psych IS NULL OR NOT app.is_active_actor('PATIENT') THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  PERFORM 1 FROM app.users WHERE id=psych FOR UPDATE;
  SELECT * INTO u FROM app.users WHERE id=app.current_user_id() FOR UPDATE;
  IF u.status<>'ACTIVE' OR u.role<>'PATIENT' THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  SELECT * INTO inv FROM app.invitations WHERE token_hash=p_hash FOR UPDATE;
  IF inv.email<>u.email OR inv.status<>'PENDING' THEN RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  IF u.email_verified_at IS NULL THEN RETURN jsonb_build_object('code','EMAIL_NOT_VERIFIED'); END IF;
  IF inv.expires_at<=now() THEN UPDATE app.invitations SET status='EXPIRED' WHERE id=inv.id; RETURN jsonb_build_object('code','RESOURCE_NOT_FOUND'); END IF;
  IF NOT app.psychologist_has_access(psych) THEN RETURN jsonb_build_object('code','SUBSCRIPTION_INACTIVE'); END IF;
  SELECT patient_limit INTO lim FROM app.psychologist_profiles WHERE user_id=psych;
  IF (SELECT count(*) FROM app.psychologist_patient_relationships WHERE psychologist_id=psych AND status='ACTIVE')>=lim THEN RETURN jsonb_build_object('code','PATIENT_LIMIT_REACHED'); END IF;
  IF EXISTS(SELECT 1 FROM app.psychologist_patient_relationships WHERE psychologist_id=psych AND patient_id=u.id AND status IN ('PENDING','ACTIVE')) THEN RETURN jsonb_build_object('code','RELATIONSHIP_ALREADY_ACTIVE'); END IF;
  INSERT INTO app.psychologist_patient_relationships(id,psychologist_id,patient_id,status,started_at,history_access_from) VALUES(p_relationship,psych,u.id,'ACTIVE',now(),now());
  UPDATE app.invitations SET status='ACCEPTED',accepted_at=now() WHERE id=inv.id;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(u.id,'RELATIONSHIP_CREATED','relationship',p_relationship);
  RETURN jsonb_build_object('id',p_relationship);
END $$;
DROP SCHEMA billing_api CASCADE;
DROP TABLE app.billing_events,app.payment_provider_customers;
DROP SCHEMA billing_private CASCADE;
DROP TABLE app.subscriptions,app.plan_prices,app.plan_features,app.plans;
