DROP FUNCTION IF EXISTS admin_api.set_product_feedback_status(uuid,text);
DROP FUNCTION IF EXISTS admin_api.list_product_feedback(text,text,text,integer,integer);
DROP FUNCTION IF EXISTS care_api.create_product_feedback(uuid,text,jsonb,text,text,boolean);
DROP TABLE IF EXISTS app.product_feedback;
