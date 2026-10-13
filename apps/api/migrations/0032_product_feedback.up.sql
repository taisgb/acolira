-- Product/beta feedback. This is intentionally separate from app.tool_feedback,
-- which belongs to therapeutic tool executions.
CREATE TABLE app.product_feedback (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES app.users(id),
 user_role text NOT NULL,
 category text NOT NULL,
 message_encrypted jsonb NOT NULL,
 route text,
 client_version text,
 contact_allowed boolean NOT NULL DEFAULT false,
 status text NOT NULL DEFAULT 'NEW',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT product_feedback_role_check CHECK(user_role IN ('PATIENT','PSYCHOLOGIST')),
 CONSTRAINT product_feedback_category_check CHECK(category IN ('BUG','CONFUSING','SUGGESTION','POSITIVE','OTHER')),
 CONSTRAINT product_feedback_message_check CHECK(jsonb_typeof(message_encrypted)='object'),
 CONSTRAINT product_feedback_route_check CHECK(route IS NULL OR (length(route) BETWEEN 1 AND 200 AND route ~ '^/[^?#]*$')),
 CONSTRAINT product_feedback_version_check CHECK(client_version IS NULL OR (length(client_version) BETWEEN 1 AND 50 AND client_version ~ '^[A-Za-z0-9._+-]+$')),
 CONSTRAINT product_feedback_status_check CHECK(status IN ('NEW','REVIEWING','PLANNED','RESOLVED','REJECTED')),
 CONSTRAINT product_feedback_uuid_v7 CHECK(substring(id::text,15,1)='7')
);
CREATE INDEX product_feedback_created_idx ON app.product_feedback(created_at DESC,id DESC);
CREATE INDEX product_feedback_status_idx ON app.product_feedback(status,created_at DESC,id DESC);
CREATE INDEX product_feedback_category_idx ON app.product_feedback(category,created_at DESC,id DESC);
ALTER TABLE app.product_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.product_feedback FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.product_feedback TO acolira_migrator USING(true) WITH CHECK(true);
-- No direct runtime table grants. Submission and administration are only exposed
-- through narrowly scoped SECURITY DEFINER functions below.

CREATE FUNCTION care_api.create_product_feedback(
 p_id uuid,
 p_category text,
 p_message_encrypted jsonb,
 p_route text,
 p_client_version text,
 p_contact_allowed boolean
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE created timestamptz;
DECLARE role_name text:=app.current_app_role();
BEGIN
 IF role_name NOT IN ('PATIENT','PSYCHOLOGIST') OR NOT app.is_active_actor(role_name) THEN
  RAISE EXCEPTION 'access denied' USING ERRCODE='42501';
 END IF;
 IF p_id IS NULL OR substring(p_id::text,15,1)<>'7' THEN RAISE EXCEPTION 'invalid id' USING ERRCODE='22023'; END IF;
 IF p_category IS NULL OR p_category NOT IN ('BUG','CONFUSING','SUGGESTION','POSITIVE','OTHER') THEN RAISE EXCEPTION 'invalid category' USING ERRCODE='22023'; END IF;
 IF p_message_encrypted IS NULL OR jsonb_typeof(p_message_encrypted)<>'object' THEN RAISE EXCEPTION 'invalid message' USING ERRCODE='22023'; END IF;
 IF p_route IS NOT NULL AND (length(p_route) NOT BETWEEN 1 AND 200 OR p_route !~ '^/[^?#]*$') THEN RAISE EXCEPTION 'invalid route' USING ERRCODE='22023'; END IF;
 IF p_client_version IS NOT NULL AND (length(p_client_version) NOT BETWEEN 1 AND 50 OR p_client_version !~ '^[A-Za-z0-9._+-]+$') THEN RAISE EXCEPTION 'invalid client version' USING ERRCODE='22023'; END IF;
 IF p_contact_allowed IS NULL THEN RAISE EXCEPTION 'invalid contact preference' USING ERRCODE='22023'; END IF;
 INSERT INTO app.product_feedback(id,user_id,user_role,category,message_encrypted,route,client_version,contact_allowed)
 VALUES(p_id,app.current_user_id(),role_name,p_category,p_message_encrypted,p_route,p_client_version,p_contact_allowed)
 RETURNING created_at INTO created;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'PRODUCT_FEEDBACK_SUBMITTED','product_feedback',p_id);
 RETURN created;
END $$;

CREATE FUNCTION admin_api.list_product_feedback(
 p_status text,
 p_category text,
 p_role text,
 p_limit integer,
 p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'invalid page' USING ERRCODE='22023'; END IF;
 IF p_status IS NOT NULL AND p_status NOT IN ('NEW','REVIEWING','PLANNED','RESOLVED','REJECTED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 IF p_category IS NOT NULL AND p_category NOT IN ('BUG','CONFUSING','SUGGESTION','POSITIVE','OTHER') THEN RAISE EXCEPTION 'invalid category' USING ERRCODE='22023'; END IF;
 IF p_role IS NOT NULL AND p_role NOT IN ('PATIENT','PSYCHOLOGIST') THEN RAISE EXCEPTION 'invalid role' USING ERRCODE='22023'; END IF;
 SELECT COALESCE(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id DESC),'[]'::jsonb) INTO result
 FROM (
  SELECT id,user_id,user_role,category,message_encrypted,route,client_version,contact_allowed,status,created_at,updated_at
  FROM app.product_feedback
  WHERE (p_status IS NULL OR status=p_status)
    AND (p_category IS NULL OR category=p_category)
    AND (p_role IS NULL OR user_role=p_role)
  ORDER BY created_at DESC,id DESC
  LIMIT p_limit OFFSET p_offset
 ) q;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type)
 VALUES(app.current_user_id(),'ADMIN_PRODUCT_FEEDBACK_LIST','product_feedback');
 RETURN result;
END $$;

CREATE FUNCTION admin_api.set_product_feedback_status(p_id uuid,p_status text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM admin_api.require_admin();
 IF p_status IS NULL OR p_status NOT IN ('NEW','REVIEWING','PLANNED','RESOLVED','REJECTED') THEN RAISE EXCEPTION 'invalid status' USING ERRCODE='22023'; END IF;
 UPDATE app.product_feedback SET status=p_status,updated_at=now() WHERE id=p_id AND status IS DISTINCT FROM p_status;
 IF NOT FOUND THEN
  IF EXISTS(SELECT 1 FROM app.product_feedback WHERE id=p_id AND status=p_status) THEN RETURN true; END IF;
  RETURN false;
 END IF;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type,resource_id)
 VALUES(app.current_user_id(),'ADMIN_PRODUCT_FEEDBACK_STATUS_CHANGED','product_feedback',p_id);
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION care_api.create_product_feedback(uuid,text,jsonb,text,text,boolean),admin_api.list_product_feedback(text,text,text,integer,integer),admin_api.set_product_feedback_status(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.create_product_feedback(uuid,text,jsonb,text,text,boolean),admin_api.list_product_feedback(text,text,text,integer,integer),admin_api.set_product_feedback_status(uuid,text) TO acolira_app;
