CREATE FUNCTION admin_api.queue_overview() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM admin_api.require_admin();
 -- Only operational columns: never project payloads, recipients, resource IDs or storage keys.
 WITH jobs AS (
  SELECT 'PASSWORD_MAIL'::text AS queue,status,attempts,5 AS max_attempts,available_at,expires_at,lease_until,created_at FROM auth_private.recovery_outbox
  UNION ALL SELECT 'ACCOUNT_MAIL',status,attempts,5,available_at,expires_at,lease_until,created_at FROM auth_private.account_outbox
  UNION ALL SELECT 'CARE_MAIL',status,attempts,5,available_at,expires_at,lease_until,created_at FROM care_private.mail_outbox
  UNION ALL SELECT 'BILLING_RECOVERY',status,attempts,6,available_at,expires_at,lease_until,created_at FROM billing_private.recovery_jobs
  UNION ALL SELECT 'STORAGE_CLEANUP',status,attempts,5,available_at,NULL::timestamptz,lease_until,created_at FROM care_private.storage_cleanup
 ), classified AS (
  SELECT *,CASE WHEN status<>'PENDING' THEN NULL
   WHEN lease_until>now() THEN 'IN_FLIGHT'
   WHEN expires_at<=now() OR attempts>=max_attempts THEN 'AWAITING_FINALIZATION'
   WHEN available_at<=now() THEN 'READY' ELSE 'SCHEDULED' END AS pending_state FROM jobs
 ), queues(queue) AS (VALUES('PASSWORD_MAIL'),('ACCOUNT_MAIL'),('CARE_MAIL'),('BILLING_RECOVERY'),('STORAGE_CLEANUP')),
 summaries AS (
  SELECT q.queue,jsonb_build_object('queue',q.queue,'total',count(j.status),
   'pending',count(*) FILTER(WHERE j.status='PENDING'),
   'succeeded',count(*) FILTER(WHERE j.status IN ('DELIVERED','DONE','DELETED')),
   'canceled',count(*) FILTER(WHERE j.status='CANCELED'),'expired',count(*) FILTER(WHERE j.status='EXPIRED'),
   'failed',count(*) FILTER(WHERE j.status='FAILED'),'review',count(*) FILTER(WHERE j.status='REVIEW'),
   'inFlight',count(*) FILTER(WHERE j.pending_state='IN_FLIGHT'),
   'ready',count(*) FILTER(WHERE j.pending_state='READY'),
   'scheduled',count(*) FILTER(WHERE j.pending_state='SCHEDULED'),
   'awaitingFinalization',count(*) FILTER(WHERE j.pending_state='AWAITING_FINALIZATION'),
   'expiredLeases',count(*) FILTER(WHERE j.status='PENDING' AND j.lease_until<=now()),
   'retrying',count(*) FILTER(WHERE j.status='PENDING' AND j.attempts>0),
   'oldestPendingAt',min(j.created_at) FILTER(WHERE j.status='PENDING'),
   'oldestReadyAt',min(j.available_at) FILTER(WHERE j.pending_state='READY')) AS summary
  FROM queues q LEFT JOIN classified j ON j.queue=q.queue GROUP BY q.queue
 ) SELECT jsonb_build_object('sampledAt',now(),'queues',jsonb_agg(summary ORDER BY queue)) INTO result FROM summaries;
 INSERT INTO app.audit_logs(actor_user_id,action,resource_type) VALUES(app.current_user_id(),'ADMIN_QUEUE_OVERVIEW','background_jobs');
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION admin_api.queue_overview() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_api.queue_overview() TO acolira_app;
