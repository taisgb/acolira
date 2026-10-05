-- Commercial entitlements are not automatically downgraded on rollback.
-- A reviewed forward migration is required to change an already granted license.
DO $$ BEGIN IF EXISTS(SELECT 1 FROM app.subscriptions s JOIN app.plans p ON p.id=s.plan_id WHERE p.code='GUEST') THEN RAISE EXCEPTION 'Guest licenses exist; reviewed entitlement rollback required'; END IF; END $$;
UPDATE app.plans SET patient_limit=4 WHERE code='GUEST';
UPDATE app.plan_features SET enabled=feature IN ('EMOTIONAL_RECORDS','EMOTIONAL_HISTORY','TEXT_SESSION_ITEMS') WHERE plan_id=(SELECT id FROM app.plans WHERE code='GUEST');
