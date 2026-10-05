DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM billing_private.recovery_jobs WHERE status IN ('PENDING','REVIEW')) THEN
   RAISE EXCEPTION 'Unresolved billing recovery jobs exist; preserve or resolve before rollback';
 END IF;
END $$;
DROP TRIGGER checkout_recovery_queue ON billing_private.checkouts;
DROP FUNCTION billing_private.queue_checkout_recovery();
DROP FUNCTION billing_api.claim_checkout_recovery(uuid);
DROP FUNCTION billing_api.finish_checkout_recovery(uuid,uuid,boolean,text);
DROP FUNCTION billing_api.own_checkout_recovery(uuid);
DROP TABLE billing_private.recovery_jobs;
