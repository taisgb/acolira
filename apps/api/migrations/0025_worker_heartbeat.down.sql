DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM care_private.worker_heartbeats) THEN RAISE EXCEPTION 'Worker heartbeat history exists; explicit maintenance review required'; END IF;
END $$;
DROP FUNCTION admin_api.worker_status(integer,integer),care_api.register_worker(uuid,text,boolean,integer),care_api.pulse_workers(uuid),care_api.start_worker_cycle(uuid,text,uuid),care_api.finish_worker_cycle(uuid,text,uuid,text),care_api.stop_workers(uuid);
DROP TABLE care_private.worker_heartbeats;
