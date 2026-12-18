-- Run only on a disposable migrated database. No fixture survives this test.
BEGIN;
DO $$
DECLARE
  first_id text := 'teaching-extra-insert-test-first';
  second_id text := 'teaching-extra-insert-test-second';
  removed_id text := 'teaching-extra-insert-test-removed';
  other_id text := 'teaching-extra-insert-test-other';
  title_id text := 'teaching-extra-insert-test-title';
  version_id uuid := gen_random_uuid();
  new_id text;
  front_id text;
  title_new text;
  before_first jsonb;
  before_second jsonb;
  before_removed jsonb;
  before_other jsonb;
  before_version jsonb;
BEGIN
  INSERT INTO public.lesson_mp3_catalog
    (id,grade,unit,section,lesson_id,segment_id,segment_order,script_hash,script_version,authored_script,removed_from_lesson)
  VALUES
    (first_id,12,2,'reading','g12-u2-reading-supplemental','first',1,repeat('a',64),'supplemental-v1','First',false),
    (removed_id,12,2,'reading','g12-u2-reading-supplemental','removed',2,repeat('b',64),'supplemental-v1','Removed',true),
    (second_id,12,2,'reading','g12-u2-reading-supplemental','second',3,repeat('c',64),'supplemental-v1','Second',false),
    (title_id,12,2,'reading','g12-u2-reading-supplemental','title:sample:sample',8,repeat('d',64),'supplemental-v1','Title clip',false),
    (other_id,11,2,'reading','g11-u2-reading-supplemental','other',1,repeat('e',64),'supplemental-v1','Other',false);
  INSERT INTO public.lesson_mp3_versions
    (id,clip_id,script_hash,script_version,status,storage_path,bytes,script_text)
  VALUES (version_id,second_id,repeat('c',64),'supplemental-v1','approved','test/existing.mp3',100,'Second');
  UPDATE public.lesson_mp3_catalog SET approved_version = version_id WHERE id = second_id;

  SELECT to_jsonb(c) - 'segment_order' INTO before_first FROM public.lesson_mp3_catalog c WHERE id = first_id;
  SELECT to_jsonb(c) - 'segment_order' INTO before_second FROM public.lesson_mp3_catalog c WHERE id = second_id;
  SELECT to_jsonb(c) - 'segment_order' INTO before_removed FROM public.lesson_mp3_catalog c WHERE id = removed_id;
  SELECT to_jsonb(c) INTO before_other FROM public.lesson_mp3_catalog c WHERE id = other_id;
  SELECT to_jsonb(v) INTO before_version FROM public.lesson_mp3_versions v WHERE id = version_id;

  new_id := public.lesson_mp3_insert_teaching_clip(12,2,'reading',first_id,'after','New grammar');
  front_id := public.lesson_mp3_insert_teaching_clip(12,2,'reading',first_id,'before','Opening grammar');
  title_new := public.lesson_mp3_insert_teaching_clip(12,2,'reading',title_id,'after','Title explanation');
  IF (SELECT array_agg(id ORDER BY segment_order,created_at,id)
      FROM public.lesson_mp3_catalog WHERE lesson_id = 'g12-u2-reading-supplemental'
        AND NOT starts_with(segment_id,'title:'))
    IS DISTINCT FROM ARRAY[front_id,first_id,new_id,removed_id,second_id] THEN
    RAISE EXCEPTION 'Wrong supplemental clip order';
  END IF;
  IF (SELECT to_jsonb(c) - 'segment_order' FROM public.lesson_mp3_catalog c WHERE id = first_id) IS DISTINCT FROM before_first
    OR (SELECT to_jsonb(c) - 'segment_order' FROM public.lesson_mp3_catalog c WHERE id = second_id) IS DISTINCT FROM before_second
    OR (SELECT to_jsonb(c) - 'segment_order' FROM public.lesson_mp3_catalog c WHERE id = removed_id) IS DISTINCT FROM before_removed
    OR (SELECT to_jsonb(c) FROM public.lesson_mp3_catalog c WHERE id = other_id) IS DISTINCT FROM before_other
    OR (SELECT to_jsonb(v) FROM public.lesson_mp3_versions v WHERE id = version_id) IS DISTINCT FROM before_version THEN
    RAISE EXCEPTION 'Existing clip identity, narration, approval or version changed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.lesson_mp3_catalog WHERE id = new_id AND authored_script = 'New grammar'
      AND approved_version IS NULL AND script_draft IS NULL)
    OR EXISTS (SELECT 1 FROM public.lesson_mp3_versions WHERE clip_id IN (new_id,front_id,title_new))
    OR EXISTS (SELECT 1 FROM public.lesson_mp3_jobs WHERE clip_id IN (new_id,front_id,title_new))
    OR NOT EXISTS (SELECT 1 FROM public.lesson_mp3_catalog WHERE id = title_new AND segment_id = 'title:sample:sample' AND segment_order = 2)
    THEN RAISE EXCEPTION 'New clip was not an independent, unprepared sibling'; END IF;
  BEGIN
    PERFORM public.lesson_mp3_insert_teaching_clip(10,2,'reading',first_id,'after','Cross grade');
    RAISE EXCEPTION 'Cross-scope insert accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  BEGIN
    PERFORM public.lesson_mp3_insert_teaching_clip(12,2,'reading',removed_id,'after','Removed anchor');
    RAISE EXCEPTION 'Removed anchor accepted';
  EXCEPTION WHEN SQLSTATE 'PT409' THEN NULL;
  END;
  IF has_function_privilege('anon', 'public.lesson_mp3_insert_teaching_clip(integer,integer,text,text,text,text)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.lesson_mp3_insert_teaching_clip(integer,integer,text,text,text,text)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.lesson_mp3_insert_teaching_clip(integer,integer,text,text,text,text)', 'EXECUTE')
    THEN RAISE EXCEPTION 'Wrong insertion RPC grants'; END IF;
END $$;
ROLLBACK;
