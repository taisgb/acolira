-- Align the existing Guest license to the explicitly approved Advanced capabilities.
-- Does not change identity role, price, billing workflow or beta allowlist.
UPDATE app.plans g SET patient_limit=a.patient_limit FROM app.plans a WHERE g.code='GUEST' AND a.code='ADVANCED';
INSERT INTO app.plan_features(plan_id,feature,enabled)
 SELECT g.id,f.feature,f.enabled FROM app.plans g CROSS JOIN app.plans a JOIN app.plan_features f ON f.plan_id=a.id WHERE g.code='GUEST' AND a.code='ADVANCED'
 ON CONFLICT(plan_id,feature) DO UPDATE SET enabled=EXCLUDED.enabled;
