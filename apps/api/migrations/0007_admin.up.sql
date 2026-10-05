CREATE SCHEMA admin_api AUTHORIZATION acolira_migrator;
REVOKE ALL ON SCHEMA admin_api FROM PUBLIC;
GRANT USAGE ON SCHEMA admin_api TO acolira_app;
CREATE TABLE auth_private.admin_mfa (
 user_id uuid PRIMARY KEY REFERENCES app.users(id), secret_encrypted jsonb NOT NULL,
 generation uuid NOT NULL, last_counter bigint NOT NULL DEFAULT -1, confirmed_at timestamptz,
 updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE auth_private.admin_mfa ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_private.admin_mfa FORCE ROW LEVEL SECURITY;
CREATE POLICY admin_mfa_owner ON auth_private.admin_mfa TO acolira_migrator USING(true) WITH CHECK(true);
ALTER TABLE app.sessions ADD COLUMN mfa_verified_at timestamptz;
ALTER TABLE app.sessions ADD CONSTRAINT session_mfa_bounds CHECK(mfa_verified_at IS NULL OR (mfa_verified_at>=created_at AND expires_at<=mfa_verified_at+interval '8 hours'));

CREATE FUNCTION app.admin_authorized() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT app.current_app_role()='ADMIN' AND EXISTS(
  SELECT 1 FROM app.users u JOIN app.sessions s ON s.user_id=u.id JOIN auth_private.admin_mfa m ON m.user_id=u.id
  WHERE u.id=app.current_user_id() AND u.role='ADMIN' AND u.status='ACTIVE'
    AND s.id=NULLIF(current_setting('app.session_id',true),'')::uuid AND s.revoked_at IS NULL
    AND s.expires_at>now() AND s.mfa_verified_at IS NOT NULL AND s.mfa_verified_at>now()-interval '8 hours'
    AND m.confirmed_at IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION app.admin_authorized() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.admin_authorized() TO acolira_app;
ALTER POLICY sessions_read_self ON app.sessions USING(user_id=app.current_user_id() AND
 (app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST') OR app.admin_authorized()));

CREATE FUNCTION auth_api.lookup_admin_mfa(p_email text) RETURNS TABLE(user_id uuid,secret_encrypted jsonb,generation uuid)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT u.id,m.secret_encrypted,m.generation FROM app.users u JOIN auth_private.admin_mfa m ON m.user_id=u.id
 JOIN auth_private.credentials c ON c.user_id=u.id
 WHERE u.email=p_email AND u.role='ADMIN' AND u.status='ACTIVE' AND (c.locked_until IS NULL OR c.locked_until<=now());
$$;
CREATE FUNCTION auth_api.create_admin_session(p_user uuid,p_hash text,p_generation uuid,p_counter bigint,p_session uuid,p_refresh text)
RETURNS TABLE(user_id uuid,role text,session_id uuid,expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE u app.users%ROWTYPE; c auth_private.credentials%ROWTYPE; m auth_private.admin_mfa%ROWTYPE; expiry timestamptz:=now()+interval '8 hours';
BEGIN
 SELECT * INTO u FROM app.users WHERE id=p_user FOR UPDATE;
 SELECT * INTO c FROM auth_private.credentials WHERE auth_private.credentials.user_id=p_user;
 SELECT * INTO m FROM auth_private.admin_mfa WHERE auth_private.admin_mfa.user_id=p_user FOR UPDATE;
 IF u.id IS NULL OR u.role<>'ADMIN' OR u.status<>'ACTIVE' OR c.password_hash IS DISTINCT FROM p_hash
 OR c.locked_until>now() OR m.user_id IS NULL OR m.generation IS DISTINCT FROM p_generation
 OR p_counter IS NULL OR p_counter<=m.last_counter OR abs(p_counter-floor(extract(epoch FROM now())/30)::bigint)>1 THEN RETURN; END IF;
 UPDATE auth_private.admin_mfa SET last_counter=p_counter,confirmed_at=COALESCE(confirmed_at,now()) WHERE auth_private.admin_mfa.user_id=p_user;
 INSERT INTO app.sessions(id,user_id,expires_at,mfa_verified_at) VALUES(p_session,p_user,expiry,now());
 INSERT INTO auth_private.refresh_tokens(token_hash,session_id) VALUES(p_refresh,p_session);
 UPDATE auth_private.credentials SET failed_attempts=0,locked_until=NULL WHERE auth_private.credentials.user_id=p_user;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(p_user,'ADMIN_MFA_LOGIN','session',p_session);
 RETURN QUERY SELECT u.id,u.role,p_session,expiry;
END $$;
CREATE OR REPLACE FUNCTION auth_api.rotate_refresh(p_old_hash text, p_new_hash text)
RETURNS TABLE(outcome text, user_id uuid, role text, session_id uuid, expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE uid uuid; sid uuid; u app.users%ROWTYPE; s app.sessions%ROWTYPE; t auth_private.refresh_tokens%ROWTYPE;
BEGIN
  SELECT ss.user_id,ss.id INTO uid,sid FROM auth_private.refresh_tokens rt JOIN app.sessions ss ON ss.id=rt.session_id WHERE rt.token_hash=p_old_hash;
  IF uid IS NULL THEN RETURN; END IF;
  -- A single lock order across login, rotation, password change and logout-all.
  SELECT * INTO u FROM app.users WHERE id=uid FOR UPDATE;
  SELECT * INTO s FROM app.sessions WHERE id=sid FOR UPDATE;
  SELECT * INTO t FROM auth_private.refresh_tokens WHERE token_hash=p_old_hash FOR UPDATE;
  IF u.status <> 'ACTIVE' OR u.role NOT IN ('PATIENT','PSYCHOLOGIST','ADMIN') OR (u.role='ADMIN' AND (s.mfa_verified_at IS NULL OR s.mfa_verified_at<=now()-interval '8 hours' OR NOT EXISTS(SELECT 1 FROM auth_private.admin_mfa m WHERE m.user_id=uid AND m.confirmed_at IS NOT NULL))) OR s.revoked_at IS NOT NULL OR s.expires_at <= now() THEN RETURN; END IF;
  IF t.used_at IS NOT NULL THEN
    UPDATE app.sessions SET revoked_at=now() WHERE id=sid;
    INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'REFRESH_REUSE_DETECTED','session',sid);
    -- Return an outcome, not an exception: family revocation must COMMIT.
    RETURN QUERY SELECT 'REUSED'::text,uid,u.role,sid,s.expires_at;
    RETURN;
  END IF;
  UPDATE auth_private.refresh_tokens SET used_at=now() WHERE token_hash=p_old_hash;
  INSERT INTO auth_private.refresh_tokens(token_hash,session_id) VALUES(p_new_hash,sid);
  INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(uid,'SESSION_REFRESHED','session',sid);
  RETURN QUERY SELECT 'ROTATED'::text,uid,u.role,sid,s.expires_at;
END $$;


CREATE FUNCTION admin_api.require_admin() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN IF NOT app.admin_authorized() THEN RAISE EXCEPTION 'access denied' USING ERRCODE='42501'; END IF; END $$;
CREATE FUNCTION admin_api.list(p_kind text,p_limit integer,p_offset integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid page' USING ERRCODE='22023'; END IF;
 CASE p_kind
 WHEN 'users' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT id,email,role,status,display_name,created_at FROM app.users ORDER BY created_at DESC,id DESC LIMIT p_limit OFFSET p_offset) q;
 WHEN 'relationships' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT id,psychologist_id,patient_id,status,started_at,ended_at FROM app.psychologist_patient_relationships ORDER BY started_at DESC,id DESC LIMIT p_limit OFFSET p_offset) q;
 WHEN 'invitations' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT id,psychologist_id,status,expires_at,created_at FROM app.invitations ORDER BY created_at DESC,id DESC LIMIT p_limit OFFSET p_offset) q;
 WHEN 'subscriptions' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT s.id,s.psychologist_id,p.code AS plan_code,CASE WHEN s.status='TRIALING' AND s.trial_ends_at<=now() THEN 'EXPIRED' WHEN s.status='ACTIVE' AND s.current_period_end<=now() THEN 'PAST_DUE' ELSE s.status END AS status,s.trial_ends_at,s.current_period_end,s.billing_cycle,s.amount,s.currency FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id ORDER BY s.created_at DESC,s.id DESC LIMIT p_limit OFFSET p_offset) q;
 WHEN 'plans' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT id,code,name,kind,active,public,checkout_enabled,trial_days,patient_limit,
    (SELECT jsonb_object_agg(feature,enabled) FROM app.plan_features WHERE plan_id=p.id) AS features,
    (SELECT jsonb_agg(jsonb_build_object('billingCycle',billing_cycle,'amount',amount,'currency',currency,'active',active) ORDER BY billing_cycle) FROM app.plan_prices WHERE plan_id=p.id) AS prices
    FROM app.plans p ORDER BY code LIMIT p_limit OFFSET p_offset) q;
 WHEN 'audit' THEN SELECT COALESCE(jsonb_agg(to_jsonb(q)),'[]') INTO result FROM
  (SELECT id,actor_user_id,action,resource_type,resource_id,created_at FROM app.audit_logs ORDER BY created_at DESC,id DESC LIMIT p_limit OFFSET p_offset) q;
 ELSE RAISE EXCEPTION 'unknown resource' USING ERRCODE='22023'; END CASE;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_LIST_'||upper(p_kind),'administration');
 RETURN result;
END $$;
CREATE FUNCTION admin_api.overview() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT jsonb_build_object('patients',(SELECT count(*) FROM app.users WHERE role='PATIENT'),
 'psychologists',(SELECT count(*) FROM app.users WHERE role='PSYCHOLOGIST'),
 'activeRelationships',(SELECT count(*) FROM app.psychologist_patient_relationships WHERE status='ACTIVE'),
 'currentTrials',(SELECT count(*) FROM app.subscriptions WHERE status='TRIALING' AND trial_ends_at>now()),
 'guestSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='GUEST'),
 'activePaidSubscriptions',(SELECT count(*) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'contractedMrrCents',(SELECT COALESCE(round(sum(CASE WHEN billing_cycle='ANNUAL' THEN amount::numeric/12 ELSE amount END)),0) FROM app.subscriptions WHERE status='ACTIVE' AND current_period_end>now()),
 'currency','BRL') INTO result;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_OVERVIEW_READ','administration');
 RETURN result;
END $$;
CREATE FUNCTION admin_api.set_user_status(p_user uuid,p_status text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('ACTIVE','BLOCKED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 -- Administrative identities are managed through the trusted provisioning procedure.
 UPDATE app.users SET status=p_status,updated_at=now() WHERE id=p_user AND role IN ('PATIENT','PSYCHOLOGIST');
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_ACCOUNT_'||p_status,'user',p_user);
 RETURN true;
END $$;
CREATE FUNCTION admin_api.set_guest(p_user uuid,p_enabled boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_enabled IS NULL THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 IF NOT EXISTS(SELECT 1 FROM app.subscriptions WHERE psychologist_id=p_user) THEN RETURN false; END IF;
 IF NOT p_enabled AND NOT EXISTS(SELECT 1 FROM app.subscriptions WHERE psychologist_id=p_user AND status='GUEST') THEN RETURN false; END IF;
 PERFORM billing_private.assign_guest(p_user,NOT p_enabled);
 RETURN true;
END $$;
CREATE FUNCTION admin_api.end_relationship(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psychologist uuid;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT psychologist_id INTO psychologist FROM app.psychologist_patient_relationships WHERE id=p_id;
 IF psychologist IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM app.users WHERE id=psychologist FOR UPDATE;
 UPDATE app.psychologist_patient_relationships SET status='ENDED',ended_at=now(),updated_at=now() WHERE id=p_id AND status='ACTIVE';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_RELATIONSHIP_ENDED','relationship',p_id);
 RETURN true;
END $$;
CREATE FUNCTION admin_api.cancel_invitation(p_id uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE psychologist uuid;
BEGIN
 PERFORM admin_api.require_admin();
 SELECT psychologist_id INTO psychologist FROM app.invitations WHERE id=p_id;
 IF psychologist IS NULL THEN RETURN false; END IF;
 PERFORM 1 FROM app.users WHERE id=psychologist FOR UPDATE;
 UPDATE app.invitations SET status='CANCELED' WHERE id=p_id AND status='PENDING';
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_INVITATION_REVOKED','invitation',p_id);
 RETURN true;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA admin_api FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.list(text,integer,integer),admin_api.overview(),admin_api.set_user_status(uuid,text),admin_api.set_guest(uuid,boolean),admin_api.end_relationship(uuid),admin_api.cancel_invitation(uuid) TO acolira_app;
REVOKE ALL ON FUNCTION auth_api.lookup_admin_mfa(text),auth_api.create_admin_session(uuid,text,uuid,bigint,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_api.lookup_admin_mfa(text),auth_api.create_admin_session(uuid,text,uuid,bigint,uuid,text) TO acolira_app;

CREATE FUNCTION admin_api.extend_trial(p_user uuid,p_end timestamptz) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE current_trial app.subscriptions%ROWTYPE; expiry timestamptz;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_end IS NULL THEN RAISE EXCEPTION 'invalid extension' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM app.users WHERE id=p_user AND role='PSYCHOLOGIST' AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO current_trial FROM app.subscriptions WHERE psychologist_id=p_user FOR UPDATE;
 IF current_trial.status IS DISTINCT FROM 'TRIALING' THEN RETURN false; END IF;
 IF p_end=current_trial.trial_ends_at THEN RETURN true; END IF;
 IF p_end<=greatest(current_trial.trial_ends_at,now()) OR p_end>greatest(current_trial.trial_ends_at,now())+interval '30 days' THEN RETURN false; END IF;
 expiry=p_end;
 IF expiry>current_trial.trial_started_at+interval '90 days' THEN RETURN false; END IF;
 UPDATE app.subscriptions SET trial_ends_at=expiry,updated_at=now() WHERE psychologist_id=p_user;
 UPDATE app.psychologist_profiles SET trial_ends_at=expiry WHERE user_id=p_user;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'ADMIN_TRIAL_EXTENDED','subscription',p_user);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION admin_api.extend_trial(uuid,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.extend_trial(uuid,timestamptz) TO acolira_app;
