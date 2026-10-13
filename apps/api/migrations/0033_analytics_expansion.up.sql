-- Activate the premium features proposed for Advanced and internal equivalents.
INSERT INTO app.plan_features(plan_id,feature,enabled)
SELECT id,'ADVANCED_REPORTS',true FROM app.plans WHERE code IN ('ADVANCED','GUEST','BETA')
ON CONFLICT(plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;

-- Structured, optional patient-selected categories. Never inferred from free text.
ALTER TABLE app.emotional_records ADD COLUMN context_tags text[] NOT NULL DEFAULT ARRAY[]::text[], ADD COLUMN context_analysis_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE app.emotional_records ADD CONSTRAINT record_context_tags CHECK(cardinality(context_tags)<=4 AND array_position(context_tags,NULL) IS NULL AND context_tags <@ ARRAY['WORK','RELATIONSHIPS','FAMILY','HEALTH','SLEEP','STUDY','LEISURE','OTHER']::text[]);
GRANT INSERT(context_tags,context_analysis_allowed),UPDATE(context_tags,context_analysis_allowed) ON app.emotional_records TO acolira_app;

CREATE TABLE app.care_goals (
 id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'),
 patient_id uuid NOT NULL REFERENCES app.users(id),
 psychologist_id uuid NOT NULL REFERENCES app.users(id),
 relationship_id uuid NOT NULL REFERENCES app.psychologist_patient_relationships(id),
 definition_encrypted jsonb NOT NULL CHECK(jsonb_typeof(definition_encrypted)='object'),
 status text NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','ACTIVE','DECLINED','WITHDRAWN','COMPLETED')),
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE app.care_goal_observations (
 id uuid PRIMARY KEY CHECK(substring(id::text,15,1)='7'),
 goal_id uuid NOT NULL REFERENCES app.care_goals(id),
 value_encrypted jsonb NOT NULL CHECK(jsonb_typeof(value_encrypted)='object'),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX care_goals_relationship_idx ON app.care_goals(relationship_id,created_at DESC,id);
CREATE INDEX care_goal_observations_goal_idx ON app.care_goal_observations(goal_id,created_at DESC,id);
ALTER TABLE app.care_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.care_goals FORCE ROW LEVEL SECURITY;
ALTER TABLE app.care_goal_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.care_goal_observations FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.care_goals TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY migration_owner ON app.care_goal_observations TO acolira_migrator USING(true) WITH CHECK(true);

-- No runtime table grants. Functions recheck current relationship, actor and premium
-- plan before returning encrypted goal content. Administrator has no access path.
CREATE FUNCTION care_api.list_care_goals(p_patient uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF app.is_active_actor('PATIENT') THEN
  IF p_patient IS NOT NULL AND p_patient<>app.current_user_id() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 ELSIF NOT app.is_active_actor('PSYCHOLOGIST') OR p_patient IS NULL OR NOT app.can_access_patient(p_patient)
   OR NOT billing_api.has_feature(app.current_user_id(),'ADVANCED_REPORTS') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501';
 END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id),'[]'::jsonb) INTO result FROM (
  SELECT g.*,CASE WHEN app.is_active_actor('PATIENT') OR g.status IN ('ACTIVE','COMPLETED') THEN COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at,o.id)
    FROM (SELECT x.id,x.value_encrypted,x.created_at FROM app.care_goal_observations x WHERE x.goal_id=g.id AND x.created_at>=g.accepted_at AND (app.is_active_actor('PATIENT') OR x.created_at>=r.history_access_from) ORDER BY x.created_at DESC,x.id DESC LIMIT 90) o),'[]'::jsonb) ELSE '[]'::jsonb END AS observations
  FROM app.care_goals g JOIN app.psychologist_patient_relationships r ON r.id=g.relationship_id
  WHERE ((app.is_active_actor('PATIENT') AND g.patient_id=app.current_user_id()) OR
     (r.status='ACTIVE' AND billing_api.has_feature(g.psychologist_id,'ADVANCED_REPORTS') AND g.psychologist_id=app.current_user_id() AND g.patient_id=p_patient AND g.created_at>=r.history_access_from AND app.can_access_patient(g.patient_id)))
  ORDER BY g.created_at DESC,g.id LIMIT 100
 ) q;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOALS_READ','patient',COALESCE(p_patient,app.current_user_id()));
 RETURN result;
END $$;
CREATE FUNCTION care_api.create_care_goal(p_id uuid,p_patient uuid,p_definition jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE rel uuid;
BEGIN
 IF NOT app.is_active_actor('PSYCHOLOGIST') OR NOT app.can_access_patient(p_patient) OR NOT billing_api.has_feature(app.current_user_id(),'ADVANCED_REPORTS') THEN RETURN false; END IF;
 SELECT id INTO rel FROM app.psychologist_patient_relationships WHERE patient_id=p_patient AND psychologist_id=app.current_user_id() AND status='ACTIVE' FOR UPDATE;
 IF rel IS NULL THEN RETURN false; END IF;
 IF (SELECT count(*) FROM app.care_goals WHERE relationship_id=rel AND status IN ('PROPOSED','ACTIVE'))>=50 THEN RAISE EXCEPTION 'limit' USING ERRCODE='22023'; END IF;
 INSERT INTO app.care_goals(id,patient_id,psychologist_id,relationship_id,definition_encrypted) VALUES(p_id,p_patient,app.current_user_id(),rel,p_definition);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_PROPOSED','care_goal',p_id);
 RETURN true;
END $$;
CREATE FUNCTION care_api.set_care_goal_status(p_id uuid,p_version integer,p_status text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 SELECT * INTO g FROM app.care_goals WHERE id=p_id FOR UPDATE;
 IF g.id IS NULL THEN RETURN false; END IF;
 IF app.is_active_actor('PATIENT') AND g.patient_id=app.current_user_id() THEN
  IF NOT ((g.status='PROPOSED' AND p_status IN ('ACTIVE','DECLINED')) OR (g.status IN ('ACTIVE','COMPLETED') AND p_status='WITHDRAWN')) THEN RETURN false; END IF;
 ELSIF app.is_active_actor('PSYCHOLOGIST') AND g.psychologist_id=app.current_user_id() AND app.can_access_patient(g.patient_id) THEN
  IF g.status<>'ACTIVE' OR p_status<>'COMPLETED' THEN RETURN false; END IF;
 ELSE RETURN false;
 END IF;
 IF p_status IN ('ACTIVE','COMPLETED') THEN
  PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
  IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'ADVANCED_REPORTS') THEN RETURN false; END IF;
 END IF;
 IF p_version IS NULL OR g.version<>p_version THEN RAISE EXCEPTION 'version conflict' USING ERRCODE='40001'; END IF;
 UPDATE app.care_goals SET status=p_status,version=version+1,updated_at=now(),accepted_at=CASE WHEN p_status='ACTIVE' THEN now() ELSE accepted_at END WHERE id=p_id;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_STATUS_CHANGED','care_goal',p_id);
 RETURN true;
END $$;
CREATE FUNCTION care_api.observe_care_goal(p_id uuid,p_goal uuid,p_value jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE g app.care_goals%ROWTYPE;
BEGIN
 SELECT * INTO g FROM app.care_goals WHERE id=p_goal FOR UPDATE;
 IF g.id IS NULL OR g.status<>'ACTIVE' OR NOT app.is_active_actor('PATIENT') OR g.patient_id<>app.current_user_id() THEN RETURN false; END IF;
 PERFORM 1 FROM app.psychologist_patient_relationships WHERE id=g.relationship_id AND status='ACTIVE' FOR UPDATE;
 IF NOT FOUND OR NOT billing_api.has_feature(g.psychologist_id,'ADVANCED_REPORTS') THEN RETURN false; END IF;
 IF (SELECT count(*) FROM app.care_goal_observations WHERE goal_id=p_goal AND created_at>=now()-interval '1 day')>=24 THEN RAISE EXCEPTION 'limit' USING ERRCODE='22023'; END IF;
 INSERT INTO app.care_goal_observations(id,goal_id,value_encrypted) VALUES(p_id,p_goal,p_value);
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id) VALUES(app.current_user_id(),'CARE_GOAL_OBSERVED','care_goal',p_goal);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION care_api.list_care_goals(uuid),care_api.create_care_goal(uuid,uuid,jsonb),care_api.set_care_goal_status(uuid,integer,text),care_api.observe_care_goal(uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.list_care_goals(uuid),care_api.create_care_goal(uuid,uuid,jsonb),care_api.set_care_goal_status(uuid,integer,text),care_api.observe_care_goal(uuid,uuid,jsonb) TO acolira_app;

-- Full patient portability is independent of the professional's plan and link.
CREATE FUNCTION care_api.export_care_goals() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 IF NOT app.is_active_actor('PATIENT') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at,q.id),'[]'::jsonb) INTO result FROM (
  SELECT g.*,COALESCE((SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at,o.id)
   FROM (SELECT x.id,x.value_encrypted,x.created_at FROM app.care_goal_observations x WHERE x.goal_id=g.id ORDER BY x.created_at,x.id LIMIT 10001) o),'[]'::jsonb) AS observations
  FROM app.care_goals g WHERE g.patient_id=app.current_user_id() ORDER BY g.created_at,g.id LIMIT 10001
 ) q;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION care_api.export_care_goals() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.export_care_goals() TO acolira_app;
