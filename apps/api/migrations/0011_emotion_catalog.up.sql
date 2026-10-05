CREATE TYPE app.emotion_valence AS ENUM ('POSITIVE','NEGATIVE');
ALTER TABLE app.emotions ADD COLUMN valence app.emotion_valence,ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
-- Keep the IDs referenced by historical records; only move the known legacy codes to their official equivalents.
UPDATE app.emotions SET code='JOY' WHERE code='alegria';
UPDATE app.emotions SET code='SADNESS' WHERE code='tristeza';
UPDATE app.emotions SET code='ANGER' WHERE code='raiva';
UPDATE app.emotions SET code='FEAR' WHERE code='medo';
UPDATE app.emotions SET code='ANXIETY' WHERE code='ansiedade';
UPDATE app.emotions SET code='FRUSTRATION' WHERE code='frustracao';
UPDATE app.emotions SET code='GUILT' WHERE code='culpa';
UPDATE app.emotions SET code='HOPE' WHERE code='esperanca';
UPDATE app.emotions SET code='TRANQUILITY' WHERE code='tranquilidade';
UPDATE app.emotions SET is_active=false,updated_at=now() WHERE code IN ('preocupacao','vergonha','solidao');
UPDATE app.emotions SET valence=CASE WHEN code IN ('JOY','HOPE','TRANQUILITY','GRATITUDE','AFFECTION','PRIDE') THEN 'POSITIVE'::app.emotion_valence WHEN code IN ('SADNESS','ANGER','FEAR','ANXIETY','FRUSTRATION','GUILT','preocupacao','vergonha','solidao') THEN 'NEGATIVE'::app.emotion_valence END;
ALTER TABLE app.emotions ALTER COLUMN valence SET NOT NULL;
ALTER TABLE app.emotions DROP COLUMN category;
CREATE TABLE app.emotion_variants (
 id uuid PRIMARY KEY,emotion_id uuid NOT NULL REFERENCES app.emotions(id),code varchar(80) NOT NULL,name varchar(120) NOT NULL,
 display_order integer NOT NULL CHECK(display_order>0),is_active boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(emotion_id,code),UNIQUE(id,emotion_id)
);
ALTER TABLE app.emotion_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.emotion_variants FORCE ROW LEVEL SECURITY;
CREATE POLICY migration_owner ON app.emotion_variants TO acolira_migrator USING(true) WITH CHECK(true);
CREATE POLICY variant_catalog_read ON app.emotion_variants FOR SELECT TO acolira_app USING(app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST'));
-- Metadata of inactive entries remains resolvable for history/analytics. The catalog endpoint filters active rows.
ALTER POLICY catalog_read ON app.emotions USING(app.is_active_actor('PATIENT') OR app.is_active_actor('PSYCHOLOGIST'));
GRANT SELECT ON app.emotion_variants TO acolira_app;
CREATE FUNCTION care_private.seed_emotions() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO app.emotions(id,code,name,valence,display_order) VALUES
('01996c00-0000-7000-8000-000000000001','JOY','Alegria','POSITIVE',1),
('01996c00-0000-7000-8000-000000000012','TRANQUILITY','Tranquilidade','POSITIVE',2),
('01996c00-0000-7000-8000-000000000011','HOPE','Esperança','POSITIVE',3),
('01996c00-0000-7000-8000-000000000103','GRATITUDE','Gratidão','POSITIVE',4),
('01996c00-0000-7000-8000-000000000104','AFFECTION','Afeto','POSITIVE',5),
('01996c00-0000-7000-8000-000000000105','PRIDE','Orgulho','POSITIVE',6),
('01996c00-0000-7000-8000-000000000005','ANXIETY','Ansiedade','NEGATIVE',7),
('01996c00-0000-7000-8000-000000000002','SADNESS','Tristeza','NEGATIVE',8),
('01996c00-0000-7000-8000-000000000003','ANGER','Raiva','NEGATIVE',9),
('01996c00-0000-7000-8000-000000000004','FEAR','Medo','NEGATIVE',10),
('01996c00-0000-7000-8000-000000000007','FRUSTRATION','Frustração','NEGATIVE',11),
('01996c00-0000-7000-8000-000000000008','GUILT','Culpa','NEGATIVE',12)
 ON CONFLICT(code) DO UPDATE SET name=EXCLUDED.name,valence=EXCLUDED.valence,display_order=EXCLUDED.display_order,updated_at=now()
 WHERE (emotions.name,emotions.valence,emotions.display_order) IS DISTINCT FROM (EXCLUDED.name,EXCLUDED.valence,EXCLUDED.display_order);
 INSERT INTO app.emotion_variants(id,emotion_id,code,name,display_order)
 SELECT v.id::uuid,e.id,v.code,v.name,v.ord FROM (VALUES
('01996c00-0000-7000-8000-000000001000','JOY','CONTENTMENT','Contentamento',1),
('01996c00-0000-7000-8000-000000001001','JOY','SATISFACTION','Satisfação',2),
('01996c00-0000-7000-8000-000000001002','JOY','ANIMATION','Animação',3),
('01996c00-0000-7000-8000-000000001003','JOY','FUN','Diversão',4),
('01996c00-0000-7000-8000-000000001004','JOY','ENTHUSIASM','Entusiasmo',5),
('01996c00-0000-7000-8000-000000001005','JOY','HAPPINESS','Felicidade',6),
('01996c00-0000-7000-8000-000000001100','TRANQUILITY','CALM','Calma',1),
('01996c00-0000-7000-8000-000000001101','TRANQUILITY','SERENITY','Serenidade',2),
('01996c00-0000-7000-8000-000000001102','TRANQUILITY','RELIEF','Alívio',3),
('01996c00-0000-7000-8000-000000001103','TRANQUILITY','PEACE','Paz',4),
('01996c00-0000-7000-8000-000000001104','TRANQUILITY','SECURITY','Segurança',5),
('01996c00-0000-7000-8000-000000001105','TRANQUILITY','BALANCE','Equilíbrio',6),
('01996c00-0000-7000-8000-000000001200','HOPE','OPTIMISM','Otimismo',1),
('01996c00-0000-7000-8000-000000001201','HOPE','CONFIDENCE','Confiança',2),
('01996c00-0000-7000-8000-000000001202','HOPE','MOTIVATION','Motivação',3),
('01996c00-0000-7000-8000-000000001203','HOPE','ENCOURAGEMENT','Encorajamento',4),
('01996c00-0000-7000-8000-000000001204','HOPE','POSITIVE_EXPECTATION','Expectativa positiva',5),
('01996c00-0000-7000-8000-000000001300','GRATITUDE','APPRECIATION','Apreciação',1),
('01996c00-0000-7000-8000-000000001301','GRATITUDE','RECOGNITION','Reconhecimento',2),
('01996c00-0000-7000-8000-000000001302','GRATITUDE','THANKFULNESS','Agradecimento',3),
('01996c00-0000-7000-8000-000000001303','GRATITUDE','VALUING','Valorização',4),
('01996c00-0000-7000-8000-000000001400','AFFECTION','CARE','Carinho',1),
('01996c00-0000-7000-8000-000000001401','AFFECTION','TENDERNESS','Ternura',2),
('01996c00-0000-7000-8000-000000001402','AFFECTION','CONNECTION','Conexão',3),
('01996c00-0000-7000-8000-000000001403','AFFECTION','WELCOME','Acolhimento',4),
('01996c00-0000-7000-8000-000000001404','AFFECTION','LOVE','Amor',5),
('01996c00-0000-7000-8000-000000001405','AFFECTION','CLOSENESS','Proximidade',6),
('01996c00-0000-7000-8000-000000001500','PRIDE','ACHIEVEMENT','Realização',1),
('01996c00-0000-7000-8000-000000001501','PRIDE','SELF_CONFIDENCE','Autoconfiança',2),
('01996c00-0000-7000-8000-000000001502','PRIDE','ACCOMPLISHMENT','Conquista',3),
('01996c00-0000-7000-8000-000000001503','PRIDE','SELF_WORTH','Valorização pessoal',4),
('01996c00-0000-7000-8000-000000001504','PRIDE','FULFILLMENT','Plenitude',5),
('01996c00-0000-7000-8000-000000001600','ANXIETY','WORRY','Preocupação',1),
('01996c00-0000-7000-8000-000000001601','ANXIETY','APPREHENSION','Apreensão',2),
('01996c00-0000-7000-8000-000000001602','ANXIETY','NERVOUSNESS','Nervosismo',3),
('01996c00-0000-7000-8000-000000001603','ANXIETY','RESTLESSNESS','Inquietação',4),
('01996c00-0000-7000-8000-000000001604','ANXIETY','TENSION','Tensão',5),
('01996c00-0000-7000-8000-000000001605','ANXIETY','AGITATION','Agitação',6),
('01996c00-0000-7000-8000-000000001700','SADNESS','DISCOURAGEMENT','Desânimo',1),
('01996c00-0000-7000-8000-000000001701','SADNESS','MELANCHOLY','Melancolia',2),
('01996c00-0000-7000-8000-000000001702','SADNESS','SORROW','Pesar',3),
('01996c00-0000-7000-8000-000000001703','SADNESS','DISAPPOINTMENT','Decepção',4),
('01996c00-0000-7000-8000-000000001704','SADNESS','EMPTINESS','Vazio',5),
('01996c00-0000-7000-8000-000000001705','SADNESS','LONGING','Saudade',6),
('01996c00-0000-7000-8000-000000001800','ANGER','IRRITATION','Irritação',1),
('01996c00-0000-7000-8000-000000001801','ANGER','INDIGNATION','Indignação',2),
('01996c00-0000-7000-8000-000000001802','ANGER','REVOLT','Revolta',3),
('01996c00-0000-7000-8000-000000001803','ANGER','IMPATIENCE','Impaciência',4),
('01996c00-0000-7000-8000-000000001804','ANGER','RESENTMENT','Ressentimento',5),
('01996c00-0000-7000-8000-000000001805','ANGER','ANNOYANCE','Incômodo',6),
('01996c00-0000-7000-8000-000000001900','FEAR','INSECURITY','Insegurança',1),
('01996c00-0000-7000-8000-000000001901','FEAR','CONCERN','Receio',2),
('01996c00-0000-7000-8000-000000001902','FEAR','DREAD','Temor',3),
('01996c00-0000-7000-8000-000000001903','FEAR','PANIC','Pânico',4),
('01996c00-0000-7000-8000-000000001904','FEAR','VULNERABILITY','Vulnerabilidade',5),
('01996c00-0000-7000-8000-000000001905','FEAR','ALARM','Alarme',6),
('01996c00-0000-7000-8000-000000002000','FRUSTRATION','DISAPPOINTMENT','Desapontamento',1),
('01996c00-0000-7000-8000-000000002001','FRUSTRATION','POWERLESSNESS','Impotência',2),
('01996c00-0000-7000-8000-000000002002','FRUSTRATION','DISSATISFACTION','Insatisfação',3),
('01996c00-0000-7000-8000-000000002003','FRUSTRATION','CONTRARIETY','Contrariedade',4),
('01996c00-0000-7000-8000-000000002004','FRUSTRATION','DEMOTIVATION','Desmotivação',5),
('01996c00-0000-7000-8000-000000002005','FRUSTRATION','IMPEDIMENT','Bloqueio',6),
('01996c00-0000-7000-8000-000000002100','GUILT','REGRET','Arrependimento',1),
('01996c00-0000-7000-8000-000000002101','GUILT','REMORSE','Remorso',2),
('01996c00-0000-7000-8000-000000002102','GUILT','SELF_BLAME','Autocobrança',3),
('01996c00-0000-7000-8000-000000002103','GUILT','RESPONSIBILITY','Responsabilização',4),
('01996c00-0000-7000-8000-000000002104','GUILT','REPROACH','Reprovação pessoal',5)
 ) AS v(id,parent,code,name,ord) JOIN app.emotions e ON e.code=v.parent
 ON CONFLICT(emotion_id,code) DO UPDATE SET name=EXCLUDED.name,display_order=EXCLUDED.display_order,updated_at=now()
 WHERE (emotion_variants.name,emotion_variants.display_order) IS DISTINCT FROM (EXCLUDED.name,EXCLUDED.display_order);
END $$;
REVOKE ALL ON FUNCTION care_private.seed_emotions() FROM PUBLIC;
SELECT care_private.seed_emotions();
ALTER TABLE app.emotional_records ADD COLUMN emotion_variant_id uuid;
ALTER TABLE app.emotional_records ADD CONSTRAINT record_variant_parent FOREIGN KEY(emotion_variant_id,emotion_id) REFERENCES app.emotion_variants(id,emotion_id);
GRANT INSERT(emotion_variant_id),UPDATE(emotion_variant_id) ON app.emotional_records TO acolira_app;
CREATE OR REPLACE FUNCTION care_private.guard_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.emotion_id=OLD.emotion_id AND NEW.emotion_variant_id IS NOT DISTINCT FROM OLD.emotion_variant_id THEN RETURN NEW; END IF;
 PERFORM 1 FROM app.emotions WHERE id=NEW.emotion_id AND is_active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'EMOTION_NOT_AVAILABLE' USING ERRCODE='23514',CONSTRAINT='record_emotion_available'; END IF;
 IF NEW.emotion_variant_id IS NOT NULL THEN
  PERFORM 1 FROM app.emotion_variants WHERE id=NEW.emotion_variant_id AND emotion_id=NEW.emotion_id AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_EMOTION_VARIANT' USING ERRCODE='23514',CONSTRAINT='record_variant_available'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER record_emotion_guard ON app.emotional_records;
CREATE TRIGGER record_emotion_guard BEFORE INSERT OR UPDATE OF emotion_id,emotion_variant_id ON app.emotional_records FOR EACH ROW EXECUTE FUNCTION care_private.guard_record();
