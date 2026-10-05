CREATE SCHEMA care_api AUTHORIZATION acolira_migrator;
CREATE SCHEMA care_private AUTHORIZATION acolira_migrator;
REVOKE ALL ON SCHEMA care_api,care_private FROM PUBLIC;
GRANT USAGE ON SCHEMA care_api TO acolira_app;

CREATE TABLE app.patient_profiles (user_id uuid PRIMARY KEY REFERENCES app.users(id), created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE app.psychologist_profiles (
  user_id uuid PRIMARY KEY REFERENCES app.users(id), created_at timestamptz NOT NULL DEFAULT now(),
  trial_started_at timestamptz, trial_ends_at timestamptz, patient_limit integer,
  CHECK ((trial_started_at IS NULL AND trial_ends_at IS NULL AND patient_limit IS NULL) OR
    (trial_started_at IS NOT NULL AND trial_ends_at IS NOT NULL AND patient_limit IS NOT NULL AND trial_ends_at > trial_started_at AND patient_limit BETWEEN 1 AND 1000))
);
INSERT INTO app.patient_profiles(user_id,created_at) SELECT id,created_at FROM app.users WHERE role='PATIENT';
INSERT INTO app.psychologist_profiles(user_id,created_at) SELECT id,created_at FROM app.users WHERE role='PSYCHOLOGIST';
CREATE FUNCTION care_private.create_profile() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.role='PATIENT' THEN INSERT INTO app.patient_profiles(user_id,created_at) VALUES(NEW.id,NEW.created_at);
  ELSIF NEW.role='PSYCHOLOGIST' THEN INSERT INTO app.psychologist_profiles(user_id,created_at) VALUES(NEW.id,NEW.created_at); END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER create_care_profile AFTER INSERT ON app.users FOR EACH ROW EXECUTE FUNCTION care_private.create_profile();

CREATE TABLE app.psychologist_patient_relationships (
  id uuid PRIMARY KEY CHECK (substring(id::text,15,1)='7'),
  psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
  patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
  status text NOT NULL CHECK(status IN ('PENDING','ACTIVE','ENDED','REVOKED')),
  started_at timestamptz NOT NULL, ended_at timestamptz, history_access_from timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK(psychologist_id<>patient_id), CHECK(history_access_from<=started_at),
  CHECK((status IN ('PENDING','ACTIVE') AND ended_at IS NULL) OR (status IN ('ENDED','REVOKED') AND ended_at IS NOT NULL AND ended_at>=started_at))
);
CREATE UNIQUE INDEX relationships_active_pair ON app.psychologist_patient_relationships(psychologist_id,patient_id) WHERE status IN ('PENDING','ACTIVE');
CREATE INDEX relationships_patient_status ON app.psychologist_patient_relationships(patient_id,status);
CREATE INDEX relationships_psychologist_status ON app.psychologist_patient_relationships(psychologist_id,status);
CREATE TABLE app.invitations (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), psychologist_id uuid NOT NULL REFERENCES app.psychologist_profiles(user_id),
  email text NOT NULL CHECK(email=lower(btrim(email))), token_hash text NOT NULL UNIQUE CHECK(token_hash ~ '^[a-f0-9]{64}$'),
  status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING','ACCEPTED','EXPIRED','CANCELED')),
  expires_at timestamptz NOT NULL, accepted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK(expires_at>created_at), CHECK((status='ACCEPTED')=(accepted_at IS NOT NULL))
);
CREATE INDEX invitations_psychologist_status ON app.invitations(psychologist_id,status);
CREATE TABLE app.consents (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),
  patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
  scope text NOT NULL CHECK(scope IN ('NONE','LAST_30_DAYS','LAST_90_DAYS','ALL_HISTORY')),
  history_access_from timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), revoked_at timestamptz
);
CREATE UNIQUE INDEX consent_current ON app.consents(relationship_id) WHERE revoked_at IS NULL;
CREATE TABLE app.emotions (
  id uuid PRIMARY KEY, code text NOT NULL UNIQUE, name text NOT NULL, category text NOT NULL DEFAULT 'EMOTION',
  is_active boolean NOT NULL DEFAULT true, display_order integer NOT NULL
);
INSERT INTO app.emotions(id,code,name,display_order) VALUES
('01996c00-0000-7000-8000-000000000001','alegria','Alegria',1),
('01996c00-0000-7000-8000-000000000002','tristeza','Tristeza',2),
('01996c00-0000-7000-8000-000000000003','raiva','Raiva',3),
('01996c00-0000-7000-8000-000000000004','medo','Medo',4),
('01996c00-0000-7000-8000-000000000005','ansiedade','Ansiedade',5),
('01996c00-0000-7000-8000-000000000006','preocupacao','Preocupação',6),
('01996c00-0000-7000-8000-000000000007','frustracao','Frustração',7),
('01996c00-0000-7000-8000-000000000008','culpa','Culpa',8),
('01996c00-0000-7000-8000-000000000009','vergonha','Vergonha',9),
('01996c00-0000-7000-8000-000000000010','solidao','Solidão',10),
('01996c00-0000-7000-8000-000000000011','esperanca','Esperança',11),
('01996c00-0000-7000-8000-000000000012','tranquilidade','Tranquilidade',12);
CREATE TABLE app.emotional_records (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
  emotion_id uuid NOT NULL REFERENCES app.emotions(id), intensity smallint NOT NULL CHECK(intensity BETWEEN 1 AND 5),
  occurred_at timestamptz NOT NULL CHECK(occurred_at>='0001-01-01 UTC' AND occurred_at<=now()+interval '5 minutes'),
  context_encrypted jsonb CHECK(context_encrypted IS NULL OR jsonb_typeof(context_encrypted)='object'),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX records_patient_time ON app.emotional_records(patient_id,occurred_at DESC,id DESC) WHERE deleted_at IS NULL;
CREATE TABLE app.private_session_notes (
  id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'), patient_id uuid NOT NULL REFERENCES app.patient_profiles(user_id),
  content_encrypted jsonb NOT NULL CHECK(jsonb_typeof(content_encrypted)='object'),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE INDEX notes_patient_time ON app.private_session_notes(patient_id,created_at DESC,id DESC) WHERE deleted_at IS NULL;
CREATE TABLE auth_private.email_verification_tokens (
  token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'), user_id uuid NOT NULL REFERENCES app.users(id),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), used_at timestamptz,
  CHECK(expires_at>created_at)
);
CREATE INDEX verification_user ON auth_private.email_verification_tokens(user_id);

-- Migration role is reserved for provisioning and narrow internal functions. ADMIN is never granted this role.
DO $$ DECLARE tbl text; BEGIN
  FOREACH tbl IN ARRAY ARRAY['app.patient_profiles','app.psychologist_profiles','app.psychologist_patient_relationships','app.invitations','app.consents','app.emotions','app.emotional_records','app.private_session_notes','auth_private.email_verification_tokens'] LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY',tbl);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY',tbl);
    EXECUTE format('CREATE POLICY migration_owner ON %s TO acolira_migrator USING(true) WITH CHECK(true)',tbl);
  END LOOP;
END $$;
CREATE FUNCTION app.is_active_actor(p_role text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT app.current_app_role()=p_role AND EXISTS(SELECT 1 FROM app.users WHERE id=app.current_user_id() AND role=p_role AND status='ACTIVE')
$$;
CREATE FUNCTION app.psychologist_has_access(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT EXISTS(SELECT 1 FROM app.psychologist_profiles p JOIN app.users u ON u.id=p.user_id
    WHERE p.user_id=p_id AND p.trial_ends_at>now() AND u.status='ACTIVE' AND u.role='PSYCHOLOGIST' AND u.email_verified_at IS NOT NULL)
$$;
CREATE FUNCTION app.can_access_patient(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT app.is_active_actor('PSYCHOLOGIST') AND app.psychologist_has_access(app.current_user_id()) AND EXISTS(
    SELECT 1 FROM app.psychologist_patient_relationships r JOIN app.users u ON u.id=r.patient_id
    WHERE r.psychologist_id=app.current_user_id() AND r.patient_id=p_id AND r.status='ACTIVE' AND u.status='ACTIVE' AND u.role='PATIENT')
$$;
CREATE FUNCTION app.can_read_record(p_patient uuid,p_occurred timestamptz) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT (app.is_active_actor('PATIENT') AND p_patient=app.current_user_id()) OR (app.can_access_patient(p_patient) AND EXISTS(
    SELECT 1 FROM app.psychologist_patient_relationships r WHERE r.psychologist_id=app.current_user_id() AND r.patient_id=p_patient
    AND r.status='ACTIVE' AND p_occurred>=r.history_access_from))
$$;
GRANT EXECUTE ON FUNCTION app.is_active_actor(text),app.psychologist_has_access(uuid),app.can_access_patient(uuid),app.can_read_record(uuid,timestamptz) TO acolira_app;
CREATE POLICY patient_profile_read ON app.patient_profiles FOR SELECT TO acolira_app USING(
  (user_id=app.current_user_id() AND app.is_active_actor('PATIENT')) OR app.can_access_patient(user_id));
CREATE POLICY psychologist_profile_read ON app.psychologist_profiles FOR SELECT TO acolira_app USING(user_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST'));
CREATE POLICY relationship_participant ON app.psychologist_patient_relationships FOR SELECT TO acolira_app USING(
  (patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) OR (psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')));
CREATE POLICY invitations_owner ON app.invitations FOR SELECT TO acolira_app USING(psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST'));
CREATE POLICY consents_owner ON app.consents FOR SELECT TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY catalog_read ON app.emotions FOR SELECT TO acolira_app USING(is_active AND (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST')));
CREATE POLICY record_read ON app.emotional_records FOR SELECT TO acolira_app USING(app.can_read_record(patient_id,occurred_at) AND (deleted_at IS NULL OR patient_id=app.current_user_id()));
CREATE POLICY record_insert ON app.emotional_records FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT') AND deleted_at IS NULL);
CREATE POLICY record_update ON app.emotional_records FOR UPDATE TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY notes_read ON app.private_session_notes FOR SELECT TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
CREATE POLICY notes_insert ON app.private_session_notes FOR INSERT TO acolira_app WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT') AND deleted_at IS NULL);
CREATE POLICY notes_update ON app.private_session_notes FOR UPDATE TO acolira_app USING(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) WITH CHECK(patient_id=app.current_user_id() AND app.is_active_actor('PATIENT'));
GRANT SELECT ON app.patient_profiles,app.psychologist_profiles,app.psychologist_patient_relationships,app.consents,app.emotions,app.emotional_records,app.private_session_notes TO acolira_app;
GRANT SELECT(id,psychologist_id,email,status,expires_at,accepted_at,created_at) ON app.invitations TO acolira_app;
GRANT INSERT(id,patient_id,emotion_id,intensity,occurred_at,context_encrypted) ON app.emotional_records TO acolira_app;
GRANT UPDATE(emotion_id,intensity,context_encrypted,updated_at,deleted_at) ON app.emotional_records TO acolira_app;
GRANT INSERT(id,patient_id,content_encrypted) ON app.private_session_notes TO acolira_app;
GRANT UPDATE(content_encrypted,updated_at,deleted_at) ON app.private_session_notes TO acolira_app;

CREATE FUNCTION care_private.audit_content_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
    VALUES(app.current_user_id(),CASE WHEN TG_OP='INSERT' THEN 'RESOURCE_CREATED' WHEN NEW.deleted_at IS NOT NULL THEN 'RESOURCE_SOFT_DELETED' ELSE 'RESOURCE_UPDATED' END,TG_TABLE_NAME,NEW.id);
  RETURN NEW;
END $$;
CREATE TRIGGER record_audit AFTER INSERT OR UPDATE ON app.emotional_records FOR EACH ROW EXECUTE FUNCTION care_private.audit_content_change();
CREATE TRIGGER private_note_audit AFTER INSERT OR UPDATE ON app.private_session_notes FOR EACH ROW EXECUTE FUNCTION care_private.audit_content_change();
CREATE FUNCTION care_private.guard_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM app.emotions WHERE id=NEW.emotion_id AND is_active) THEN RAISE EXCEPTION 'invalid emotion' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER record_emotion_guard BEFORE INSERT OR UPDATE OF emotion_id ON app.emotional_records FOR EACH ROW EXECUTE FUNCTION care_private.guard_record();

CREATE FUNCTION care_api.ensure_trial(p_days integer,p_limit integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT app.is_active_actor('PSYCHOLOGIST') OR p_days NOT BETWEEN 1 AND 365 OR p_limit NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
  UPDATE app.psychologist_profiles p SET trial_started_at=u.created_at,trial_ends_at=u.created_at+make_interval(days=>p_days),patient_limit=p_limit
    FROM app.users u WHERE p.user_id=app.current_user_id() AND u.id=p.user_id AND p.trial_started_at IS NULL;
END $$;
CREATE FUNCTION care_api.issue_verification(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE;
BEGIN
  SELECT * INTO u FROM app.users WHERE id=app.current_user_id() AND status='ACTIVE' AND role=app.current_app_role() FOR UPDATE;
  IF u.id IS NULL OR u.email_verified_at IS NOT NULL THEN RETURN false; END IF;
  UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE user_id=u.id AND used_at IS NULL;
  INSERT INTO auth_private.email_verification_tokens(token_hash,user_id,expires_at) VALUES(p_hash,u.id,now()+interval '30 minutes');
  RETURN true;
END $$;
CREATE FUNCTION care_api.verify_email(p_hash text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE uid uuid:=app.current_user_id();
BEGIN
  PERFORM 1 FROM app.users WHERE id=uid AND status='ACTIVE' AND role=app.current_app_role() FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE auth_private.email_verification_tokens SET used_at=now() WHERE token_hash=p_hash AND user_id=uid AND used_at IS NULL AND expires_at>now();
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.users SET email_verified_at=now(),updated_at=now() WHERE id=uid;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'EMAIL_VERIFIED','user',uid);
  RETURN true;
END $$;
CREATE FUNCTION care_api.create_invitation(p_id uuid,p_email text,p_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
CREATE FUNCTION care_api.cancel_invitation(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF NOT app.is_active_actor('PSYCHOLOGIST') THEN RETURN false; END IF;
  UPDATE app.invitations SET status='CANCELED' WHERE id=p_id AND psychologist_id=app.current_user_id() AND status='PENDING';
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'INVITATION_CANCELED','invitation',p_id);
  RETURN true;
END $$;
CREATE FUNCTION care_api.accept_invitation(p_hash text,p_relationship uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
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
CREATE FUNCTION care_api.end_relationship(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  UPDATE app.psychologist_patient_relationships SET status=CASE WHEN patient_id=app.current_user_id() THEN 'REVOKED' ELSE 'ENDED' END,ended_at=now(),updated_at=now()
    WHERE id=p_id AND status='ACTIVE' AND ((patient_id=app.current_user_id() AND app.is_active_actor('PATIENT')) OR (psychologist_id=app.current_user_id() AND app.is_active_actor('PSYCHOLOGIST')));
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE app.consents SET revoked_at=now() WHERE relationship_id=p_id AND revoked_at IS NULL;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'RELATIONSHIP_ENDED','relationship',p_id);
  RETURN true;
END $$;
CREATE FUNCTION care_api.set_history_consent(p_relationship uuid,p_id uuid,p_scope text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rel app.psychologist_patient_relationships%ROWTYPE; boundary timestamptz;
BEGIN
  IF NOT app.is_active_actor('PATIENT') OR p_scope NOT IN ('NONE','LAST_30_DAYS','LAST_90_DAYS','ALL_HISTORY') THEN RETURN false; END IF;
  SELECT * INTO rel FROM app.psychologist_patient_relationships WHERE id=p_relationship AND patient_id=app.current_user_id() AND status='ACTIVE' FOR UPDATE;
  IF rel.id IS NULL THEN RETURN false; END IF;
  boundary:=CASE p_scope WHEN 'LAST_30_DAYS' THEN rel.started_at-interval '30 days' WHEN 'LAST_90_DAYS' THEN rel.started_at-interval '90 days' WHEN 'ALL_HISTORY' THEN '0001-01-01 UTC'::timestamptz ELSE rel.started_at END;
  UPDATE app.consents SET revoked_at=now() WHERE relationship_id=p_relationship AND revoked_at IS NULL;
  INSERT INTO app.consents(id,relationship_id,patient_id,scope,history_access_from) VALUES(p_id,p_relationship,rel.patient_id,p_scope,boundary);
  UPDATE app.psychologist_patient_relationships SET history_access_from=boundary,updated_at=now() WHERE id=p_relationship;
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),CASE WHEN p_scope='NONE' THEN 'HISTORY_CONSENT_REVOKED' ELSE 'HISTORY_CONSENT_GRANTED' END,'relationship',p_relationship);
  RETURN true;
END $$;
CREATE FUNCTION care_api.patient_summary(p_id uuid) RETURNS TABLE(id uuid,display_name text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT u.id,u.display_name FROM app.users u WHERE u.id=p_id AND app.can_access_patient(p_id)
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA care_api,care_private FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.ensure_trial(integer,integer),care_api.issue_verification(text),care_api.verify_email(text),
  care_api.create_invitation(uuid,text,text),care_api.cancel_invitation(uuid),care_api.accept_invitation(text,uuid),care_api.end_relationship(uuid),
  care_api.set_history_consent(uuid,uuid,text),care_api.patient_summary(uuid) TO acolira_app;
