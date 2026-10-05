CREATE TABLE care_private.worker_heartbeats (
 instance_id uuid NOT NULL,worker text NOT NULL CHECK(worker IN ('PASSWORD_MAIL','ACCOUNT_MAIL','CARE_MAIL','BILLING_RECOVERY','STORAGE_CLEANUP')),
 enabled boolean NOT NULL,poll_ms integer NOT NULL CHECK(poll_ms BETWEEN 1000 AND 60000),
 registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),observed_at timestamptz NOT NULL DEFAULT clock_timestamp(),stopped_at timestamptz,
 cycle_id uuid,started_at timestamptz,finished_at timestamptz,last_healthy_at timestamptz,
 outcome text CHECK(outcome IN ('OK','IDLE','RETRY','REVIEW','ERROR')),
 PRIMARY KEY(instance_id,worker),CHECK((cycle_id IS NULL)=(started_at IS NULL))
);
ALTER TABLE care_private.worker_heartbeats ENABLE ROW LEVEL SECURITY;
ALTER TABLE care_private.worker_heartbeats FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON care_private.worker_heartbeats TO acolira_migrator USING(true) WITH CHECK(true);

CREATE FUNCTION care_api.register_worker(p_instance uuid,p_worker text,p_enabled boolean,p_poll integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO care_private.worker_heartbeats(instance_id,worker,enabled,poll_ms) VALUES(p_instance,p_worker,p_enabled,p_poll) ON CONFLICT DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM care_private.worker_heartbeats WHERE instance_id=p_instance AND worker=p_worker AND enabled=p_enabled AND poll_ms=p_poll AND stopped_at IS NULL) THEN
  RAISE EXCEPTION 'Worker registration mismatch' USING ERRCODE='23514';
 END IF;
END $$;
CREATE FUNCTION care_api.pulse_workers(p_instance uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE care_private.worker_heartbeats SET observed_at=clock_timestamp() WHERE instance_id=p_instance AND stopped_at IS NULL;
$$;
CREATE FUNCTION care_api.start_worker_cycle(p_instance uuid,p_worker text,p_cycle uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_cycle IS NULL THEN RAISE EXCEPTION 'Cycle required' USING ERRCODE='23514'; END IF;
 UPDATE care_private.worker_heartbeats SET cycle_id=p_cycle,started_at=clock_timestamp(),observed_at=clock_timestamp()
 WHERE instance_id=p_instance AND worker=p_worker AND enabled AND stopped_at IS NULL;
 RETURN FOUND;
END $$;
CREATE FUNCTION care_api.finish_worker_cycle(p_instance uuid,p_worker text,p_cycle uuid,p_outcome text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF p_outcome IS NULL OR p_outcome NOT IN ('OK','IDLE','RETRY','REVIEW','ERROR') THEN RAISE EXCEPTION 'Invalid outcome' USING ERRCODE='23514'; END IF;
 UPDATE care_private.worker_heartbeats SET finished_at=clock_timestamp(),observed_at=clock_timestamp(),outcome=p_outcome,
 last_healthy_at=CASE WHEN p_outcome IN ('OK','IDLE') THEN clock_timestamp() ELSE last_healthy_at END
 WHERE instance_id=p_instance AND worker=p_worker AND cycle_id=p_cycle AND enabled AND stopped_at IS NULL
  AND (finished_at IS NULL OR finished_at<started_at);
 RETURN FOUND;
END $$;
CREATE FUNCTION care_api.stop_workers(p_instance uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
 UPDATE care_private.worker_heartbeats SET stopped_at=clock_timestamp(),observed_at=clock_timestamp() WHERE instance_id=p_instance AND stopped_at IS NULL;
$$;

CREATE FUNCTION admin_api.worker_status(p_limit integer,p_offset integer) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 100000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 WITH states AS (
  SELECT *,greatest(120000,3*poll_ms) AS stall_ms,
  CASE WHEN stopped_at IS NOT NULL THEN 'STOPPED'
   WHEN observed_at<=now()-interval '60 seconds' THEN 'OFFLINE'
   WHEN NOT enabled THEN 'DISABLED'
   WHEN greatest(COALESCE(started_at,registered_at),COALESCE(finished_at,registered_at))<=now()-greatest(120000,3*poll_ms)*interval '1 millisecond' THEN 'STALLED'
   WHEN started_at IS NULL THEN 'STARTING'
   WHEN finished_at IS NULL OR started_at>finished_at THEN 'RUNNING'
   WHEN outcome IN ('RETRY','REVIEW','ERROR') THEN 'DEGRADED'
   WHEN outcome='IDLE' THEN 'IDLE' ELSE 'OK' END AS state
  FROM care_private.worker_heartbeats
 ), page AS (SELECT * FROM states ORDER BY registered_at DESC,instance_id,worker LIMIT p_limit OFFSET p_offset)
 SELECT jsonb_build_object('sampledAt',now(),'offlineAfterSeconds',60,'total',(SELECT count(*) FROM states),
 'needsAttention',(SELECT count(*) FROM states WHERE state IN ('OFFLINE','STALLED','DEGRADED')),
 'items',COALESCE((SELECT jsonb_agg(jsonb_build_object(
  'instanceId',instance_id,'worker',worker,'enabled',enabled,'pollMs',poll_ms,'stallAfterMs',stall_ms,
  'registeredAt',registered_at,'observedAt',observed_at,'stoppedAt',stopped_at,'lastStartedAt',started_at,
  'lastFinishedAt',finished_at,'lastHealthyCycleAt',last_healthy_at,'lastOutcome',outcome,'state',state
 ) ORDER BY registered_at DESC,instance_id,worker) FROM page),'[]'::jsonb)) INTO result;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_WORKER_STATUS','background_workers');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION care_api.register_worker(uuid,text,boolean,integer),care_api.pulse_workers(uuid),care_api.start_worker_cycle(uuid,text,uuid),care_api.finish_worker_cycle(uuid,text,uuid,text),care_api.stop_workers(uuid),admin_api.worker_status(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION care_api.register_worker(uuid,text,boolean,integer),care_api.pulse_workers(uuid),care_api.start_worker_cycle(uuid,text,uuid),care_api.finish_worker_cycle(uuid,text,uuid,text),care_api.stop_workers(uuid),admin_api.worker_status(integer,integer) TO acolira_app;
