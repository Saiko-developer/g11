\set ON_ERROR_STOP on
-- Run with psql in an empty disposable database as its owner.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY, banned_until timestamptz);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('test.user_id',true),'')::uuid
$$;
CREATE TABLE public.profiles (id uuid PRIMARY KEY REFERENCES auth.users, status text, suspended_until timestamptz);
CREATE TABLE public.exam_generations(id uuid PRIMARY KEY, user_id uuid, unit integer, paper jsonb, created_at timestamptz DEFAULT now());
CREATE TABLE public.exam_submissions(id uuid PRIMARY KEY, user_id uuid, result jsonb, score numeric, total_marks numeric);
CREATE TABLE public.practice_attempts(
  user_id uuid, unit integer, skill text, question_key text, answer text, correct boolean,
  updated_at timestamptz DEFAULT now(), UNIQUE(user_id,unit,skill,question_key)
);
CREATE TABLE public.classroom_progress(
  user_id uuid, lesson_id text, version text, cursor integer, audio_offset double precision,
  completed integer[],revision integer,updated_at timestamptz DEFAULT now(),
  PRIMARY KEY(user_id,lesson_id,version)
);
CREATE TABLE public.lesson_mp3_catalog(id text PRIMARY KEY);
\ir ../drizzle/migrations/0040_grade12_whiteboard_support.sql
\ir ../drizzle/migrations/0029_lesson_section_completions.sql
INSERT INTO auth.users(id) VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
INSERT INTO profiles SELECT id,'active',NULL FROM auth.users;
INSERT INTO exam_generations(id,user_id,unit,paper) VALUES
  ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000001',3,
   '{"title":"First","sections":[{"items":[{"sentence":"Complete this","answer":"secret","explanation":"secret"}]}]}'),
  ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001',3,
   '{"title":"Practice","configKey":"g12-v1|practice-set:III","sections":[{"items":[{"answer":"practice answer"}]}]}'),
  ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000002',3,
   '{"title":"Different account","sections":[]}');
INSERT INTO practice_attempts VALUES ('00000000-0000-0000-0000-000000000001',3,'grammar','question','legacy',true,now());
\ir ../drizzle/migrations/0056_offline_learning.sql

GRANT USAGE ON SCHEMA auth TO authenticated;
SET ROLE authenticated;
SET test.user_id = '00000000-0000-0000-0000-000000000001';
DO $$
DECLARE
  uid uuid := auth.uid();
  rows jsonb;
  operations jsonb := '[
    {"id":"20000000-0000-0000-0000-000000000001","kind":"activity","recordId":"10:3:grammar","data":{"value":0.8}},
    {"id":"20000000-0000-0000-0000-000000000002","kind":"activity","recordId":"10:3:grammar","data":{"value":0.3}},
    {"id":"20000000-0000-0000-0000-000000000003","kind":"completion","recordId":"10:3:grammar","data":{"grade":10,"unit":3,"skill":"grammar"}},
    {"id":"20000000-0000-0000-0000-000000000004","kind":"grammar","recordId":"generated","data":{"title":"Generated exercise"}},
    {"id":"20000000-0000-0000-0000-000000000005","kind":"attempt","recordId":"[10,3,\"grammar\",\"textbook-v1\",\"question\"]",
       "data":{"grade":10,"unit":3,"skill":"grammar","scope":"textbook-v1","question":"question","answer":"wrong","correct":false}},
    {"id":"20000000-0000-0000-0000-000000000006","kind":"attempt","recordId":"[12,3,\"grammar\",\"textbook-v1\",\"question\"]",
       "data":{"grade":12,"unit":3,"skill":"grammar","scope":"textbook-v1","question":"question","answer":"right","correct":true}}
  ]';
  revision_before bigint;
BEGIN
  SELECT jsonb_agg(to_jsonb(x)) INTO rows FROM public.academy_learning_pull(uid,0) x;
  ASSERT jsonb_array_length(rows)=3;
  ASSERT rows::text LIKE '%Complete this%' AND rows::text NOT LIKE '%secret%';
  ASSERT rows::text LIKE '%practice answer%' AND rows::text NOT LIKE '%Different account%';
  BEGIN
    PERFORM public.academy_learning_pull('00000000-0000-0000-0000-000000000002',0);
    RAISE EXCEPTION 'Other account pull allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM 1 FROM public.academy_learning_records;
    RAISE EXCEPTION 'Direct access allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    PERFORM public.academy_learning_push('00000000-0000-0000-0000-000000000002', operations);
    RAISE EXCEPTION 'Other account push allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  ASSERT jsonb_array_length(public.academy_learning_push(uid,operations))=6;
  SELECT max(revision) INTO revision_before FROM public.academy_learning_pull(uid,0);
  ASSERT jsonb_array_length(public.academy_learning_push(uid,operations))=6;
  ASSERT NOT EXISTS (SELECT 1 FROM public.academy_learning_pull(uid,revision_before));
  ASSERT EXISTS (SELECT 1 FROM public.academy_learning_pull(uid,0) WHERE kind='activity' AND data->>'value'='0.8');
  ASSERT EXISTS (SELECT 1 FROM public.academy_learning_pull(uid,0) WHERE kind='attempt' AND data->>'answer'='legacy');
  ASSERT EXISTS (SELECT 1 FROM public.academy_learning_pull(uid,0) WHERE kind='attempt' AND data->>'answer'='right');
END;
$$;
RESET ROLE;

SET ROLE service_role;
DO $$
DECLARE
  learner uuid := '00000000-0000-0000-0000-000000000001';
  a jsonb;
  b jsonb;
BEGIN
  a := public.academy_sync_classroom(learner,'g10-u1-reading','v1',2,5,ARRAY[0,1],0,10,
    '30000000-0000-0000-0000-000000000001');
  b := public.academy_sync_classroom(learner,'g10-u1-reading','v1',1,2,ARRAY[2],0,10,
    '30000000-0000-0000-0000-000000000002');
  ASSERT (a->'data'->>'revision')::integer=1;
  ASSERT (b->'data'->>'revision')::integer=2;
  ASSERT (b->'data'->>'cursor')::integer=2;
  ASSERT b->'data'->'completed'='[0,1,2]'::jsonb;
  ASSERT b=public.academy_sync_classroom(learner,'g10-u1-reading','v1',1,2,ARRAY[2],0,10,
    '30000000-0000-0000-0000-000000000002');
END;
$$;
RESET ROLE;

DELETE FROM exam_generations WHERE id='10000000-0000-0000-0000-000000000001';
SET ROLE authenticated;
DO $$
BEGIN
  ASSERT EXISTS (SELECT 1 FROM public.academy_learning_pull(auth.uid(),0)
    WHERE record_id='10000000-0000-0000-0000-000000000001' AND deleted AND data IS NULL);
END;
$$;
RESET ROLE;
UPDATE profiles SET status='suspended' WHERE id=auth.uid();
SET ROLE authenticated;
DO $$
BEGIN
  BEGIN
    PERFORM public.academy_learning_pull(auth.uid(),0);
    RAISE EXCEPTION 'Suspended account allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
