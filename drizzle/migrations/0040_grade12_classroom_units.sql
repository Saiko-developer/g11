-- Extend classroom eligibility using the existing tables and the 0038 audio handoff.
ALTER TABLE public.classroom_publications
  DROP CONSTRAINT classroom_publications_lesson_id_check,
  ADD CONSTRAINT classroom_publications_lesson_id_check CHECK (
    lesson_id IN ('g10-u1-reading','g11-u1-reading','g10-u1-vocabulary','g10-u1-listening','g10-u1-speaking')
    OR lesson_id ~ '^g12-u([1-9]|1[0-2])-(reading|vocabulary|grammar|listening|speaking|writing)$'
    OR lesson_id ~ '^g(10|11)-u([1-9]|1[0-2])-(grammar|writing)$'
  );

ALTER TABLE public.classroom_script_drafts
  DROP CONSTRAINT classroom_script_drafts_lesson_id_check,
  ADD CONSTRAINT classroom_script_drafts_lesson_id_check CHECK (
    lesson_id ~ '^g12-u([1-9]|1[0-2])-(reading|vocabulary|listening|speaking|writing)$'
  );

ALTER TABLE public.unit_section_learning
  DROP CONSTRAINT unit_section_learning_unit_check,
  DROP CONSTRAINT unit_section_learning_course_grade_check,
  ADD CONSTRAINT unit_section_learning_course_grade_check CHECK (
    (grade = 10 AND unit = 1 AND course_version = 'g10-u1-course-v1')
    OR (grade = 12 AND unit BETWEEN 1 AND 12 AND course_version = 'g12-u'||unit||'-course-v1')
  );

ALTER TABLE public.unit_homework
  DROP CONSTRAINT unit_homework_unit_check,
  DROP CONSTRAINT unit_homework_course_grade_check,
  ADD CONSTRAINT unit_homework_course_grade_check CHECK (
    (grade = 10 AND unit = 1 AND course_version = 'g10-u1-course-v1')
    OR (grade = 12 AND unit BETWEEN 1 AND 12 AND course_version = 'g12-u'||unit||'-course-v1')
  );

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.save_classroom_progress(p_user uuid,p_lesson text,p_version text,p_cursor integer,p_offset double precision,p_completed integer[],p_revision integer,p_steps integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.classroom_progress; merged integer[];
BEGIN
 IF p_user IS NULL OR p_lesson IS NULL OR (p_lesson NOT IN ('g10-u1-reading','g11-u1-reading','g10-u1-vocabulary','g10-u1-listening','g10-u1-speaking') AND p_lesson !~ '^g12-u([1-9]|1[0-2])-(reading|vocabulary|grammar|listening|speaking|writing)$' AND p_lesson !~ '^g(10|11)-u([1-9]|1[0-2])-(grammar|writing)$') OR p_steps NOT BETWEEN 1 AND 1000
 OR p_cursor NOT BETWEEN 0 AND p_steps-1 OR NOT(p_offset>=0 AND p_offset<=3600)
 OR cardinality(p_completed)>p_steps OR EXISTS(SELECT 1 FROM unnest(p_completed) x WHERE x IS NULL OR x<0 OR x>=p_steps) THEN RAISE EXCEPTION 'Invalid progress'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('classroom:'||p_user::text||p_lesson||p_version,0));
 SELECT * INTO r FROM public.classroom_progress WHERE user_id=p_user AND lesson_id=p_lesson AND version=p_version;
 IF COALESCE(r.revision,0)<>p_revision THEN RETURN jsonb_build_object('ok',false,'reason','stale'); END IF;
 SELECT COALESCE(array_agg(DISTINCT x ORDER BY x),'{}') INTO merged FROM unnest(COALESCE(r.completed,'{}')||p_completed) x;
 INSERT INTO public.classroom_progress(user_id,lesson_id,version,cursor,audio_offset,completed,revision)
 VALUES(p_user,p_lesson,p_version,p_cursor,p_offset,merged,p_revision+1)
 ON CONFLICT(user_id,lesson_id,version) DO UPDATE SET cursor=EXCLUDED.cursor,audio_offset=EXCLUDED.audio_offset,completed=EXCLUDED.completed,revision=EXCLUDED.revision,updated_at=now();
 RETURN jsonb_build_object('ok',true,'revision',p_revision+1,'completed',merged);
END $$;
REVOKE ALL ON FUNCTION public.save_classroom_progress(uuid,text,text,integer,double precision,integer[],integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_classroom_progress(uuid,text,text,integer,double precision,integer[],integer,integer) TO service_role;

--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.classroom_teaching_audio(
  p_lesson text, p_revision uuid, p_version text, p_hash text, p_clips jsonb, p_publish boolean
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  d public.classroom_script_drafts;
  c public.lesson_mp3_catalog;
  clip record;
  expected text;
  previous text;
  active_id uuid;
  audio_id uuid;
  pinned uuid[] := '{}';
  missing integer := 0;
BEGIN
  IF p_lesson IS NULL OR p_lesson !~ '^g12-u([1-9]|1[0-2])-(reading|vocabulary|listening|speaking|writing)$' THEN
    RAISE EXCEPTION 'Invalid Grade 12 classroom lesson';
  END IF;
  SELECT * INTO d FROM public.classroom_script_drafts WHERE lesson_id = p_lesson FOR UPDATE;
  IF NOT FOUND OR d.revision IS DISTINCT FROM p_revision
     OR d.reviewed_revision IS DISTINCT FROM d.revision OR d.reviewed_by IS NULL
     OR d.reviewed_narration IS DISTINCT FROM d.narration THEN
    RETURN jsonb_build_object('reason', 'review_required');
  END IF;
  IF p_publish AND d.prepared_revision IS DISTINCT FROM d.revision THEN
    RETURN jsonb_build_object('reason', 'prepare_required');
  END IF;
  IF jsonb_typeof(p_clips) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_clips) <> jsonb_array_length(d.narration)
     OR (SELECT count(DISTINCT x->>'id') FROM jsonb_array_elements(p_clips) x) <> jsonb_array_length(d.narration) THEN
    RAISE EXCEPTION 'Invalid classroom audio mapping';
  END IF;

  -- Match the catalogue rows and lock them in a consistent order for both operations.
  FOR clip IN
    SELECT x->>'id' AS id, x->>'original' AS original, i
    FROM jsonb_array_elements(p_clips) WITH ORDINALITY AS source(x,i)
    ORDER BY i
  LOOP
    expected := d.reviewed_narration->>(clip.i::integer - 1);
    SELECT * INTO STRICT c FROM public.lesson_mp3_catalog
    WHERE id = clip.id AND lesson_id = p_lesson AND grade = 12 AND unit = split_part(substr(p_lesson, 6), '-', 1)::integer
      AND segment_order = clip.i FOR UPDATE;
    -- A removed clip retains its published position and its recording history.
    IF c.removed_from_lesson THEN
      IF p_publish THEN pinned := array_append(pinned, NULL::uuid); END IF;
      CONTINUE;
    END IF;
    IF p_publish THEN
      SELECT v.id INTO audio_id FROM public.lesson_mp3_versions v
      WHERE v.id = c.approved_version AND v.clip_id = c.id AND v.script_hash = c.script_hash
        AND v.status = 'approved' AND v.audio_deleted_at IS NULL AND v.storage_path IS NOT NULL
        AND v.bytes > 0 AND v.duration > 0 AND coalesce(v.script_text, clip.original) = expected;
      IF NOT FOUND THEN missing := missing + 1; END IF;
      pinned := array_append(pinned, audio_id);
    ELSE
      SELECT v.id, coalesce(v.script_text, clip.original) INTO active_id, previous
      FROM public.lesson_mp3_versions v
      WHERE v.clip_id = c.id AND v.status IN ('generating','pending');
      IF active_id IS NOT NULL AND previous IS DISTINCT FROM expected THEN
        RAISE SQLSTATE 'PT409' USING MESSAGE = 'Finish or reject the active recording for clip ' || clip.i || ' before preparing this revision.';
      END IF;
      IF active_id IS NULL THEN
        SELECT coalesce(v.script_text, clip.original) INTO previous FROM public.lesson_mp3_versions v
        WHERE v.id = c.approved_version AND v.clip_id = c.id AND v.script_hash = c.script_hash
          AND v.status = 'approved' AND v.storage_path IS NOT NULL AND v.audio_deleted_at IS NULL;
      END IF;
      -- Preserve the approved pointer. Only changed or missing recordings need a handoff.
      UPDATE public.lesson_mp3_catalog SET script_draft = CASE WHEN previous = expected THEN NULL ELSE expected END
      WHERE id = c.id AND script_draft IS DISTINCT FROM CASE WHEN previous = expected THEN NULL ELSE expected END;
    END IF;
  END LOOP;

  IF p_publish THEN
    IF missing > 0 THEN
      RETURN jsonb_build_object('reason', 'audio_required', 'missing', missing);
    END IF;
    INSERT INTO public.classroom_publications(lesson_id,version,content_hash,narration,audio_versions,reviewed_by,reviewed_at)
    VALUES(p_lesson,p_version,p_hash,d.reviewed_narration,pinned,d.reviewed_by,d.reviewed_at)
    ON CONFLICT (lesson_id,version) DO UPDATE
    SET content_hash=excluded.content_hash,narration=excluded.narration,audio_versions=excluded.audio_versions,
        reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at;
  ELSE
    UPDATE public.classroom_script_drafts SET prepared_revision = d.revision WHERE lesson_id = p_lesson;
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.classroom_teaching_audio(text,uuid,text,text,jsonb,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.classroom_teaching_audio(text,uuid,text,text,jsonb,boolean) TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.save_grade12_unit_section(
 p_user uuid, p_unit integer, p_skill text, p_lesson_version text, p_hash text,
 p_answers jsonb, p_practised boolean, p_finish boolean, p_steps integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE lesson text := 'g12-u'||p_unit||'-'||p_skill;
 course text := 'g12-u'||p_unit||'-course-v1'; done integer[]; reviewed_steps integer;
BEGIN
 IF p_user IS NULL OR p_unit IS NULL OR p_unit NOT BETWEEN 2 AND 12 OR p_skill IS NULL OR p_skill NOT IN ('reading','vocabulary','grammar','listening','speaking','writing')
    OR p_lesson_version IS DISTINCT FROM ('g12-u'||p_unit||'-teaching-v1') OR p_hash IS NULL OR length(p_hash)<>64
    OR p_steps IS NULL OR p_steps NOT BETWEEN 1 AND 1000 OR p_answers IS NULL
    OR jsonb_typeof(p_answers)<>'object' OR octet_length(p_answers::text)>16000
    OR p_practised IS NULL OR p_finish IS NULL THEN RAISE EXCEPTION 'Invalid Grade 12 section'; END IF;

 PERFORM pg_advisory_xact_lock(hashtextextended('unit-course:'||p_user::text,0));
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=p_user AND
   (status='active' OR (status='suspended' AND suspended_until<=now()))) THEN
  RETURN jsonb_build_object('ok',false,'reason','forbidden');
 END IF;
 SELECT jsonb_array_length(narration) INTO reviewed_steps FROM public.classroom_publications
 WHERE lesson_id=lesson AND version=p_lesson_version AND content_hash=p_hash FOR SHARE;
 IF reviewed_steps IS DISTINCT FROM p_steps THEN
   RETURN jsonb_build_object('ok',false,'reason','teacher_review_required');
 END IF;
 IF p_finish THEN
  SELECT completed INTO done FROM public.classroom_progress
   WHERE user_id=p_user AND lesson_id=lesson AND version=p_lesson_version;
  IF done IS NULL OR EXISTS(SELECT 1 FROM generate_series(0,p_steps-1) AS step WHERE NOT(step=ANY(done))) THEN
   RETURN jsonb_build_object('ok',false,'reason','section_incomplete');
  END IF;
  IF p_skill IN ('listening','speaking') AND NOT p_practised THEN
   RETURN jsonb_build_object('ok',false,'reason','practice_required');
  END IF;
 END IF;
 INSERT INTO public.unit_section_learning(user_id,grade,unit,course_version,skill,lesson_version,content_hash,answers,practised,completed_at)
 VALUES(p_user,12,p_unit,course,p_skill,p_lesson_version,p_hash,p_answers,p_practised,CASE WHEN p_finish THEN now() END)
 ON CONFLICT(user_id,grade,unit,course_version,skill) DO UPDATE SET
  lesson_version=EXCLUDED.lesson_version,content_hash=EXCLUDED.content_hash,answers=EXCLUDED.answers,practised=EXCLUDED.practised,
  completed_at=CASE WHEN p_finish THEN COALESCE(unit_section_learning.completed_at,now())
    WHEN unit_section_learning.content_hash=EXCLUDED.content_hash THEN unit_section_learning.completed_at END,
  updated_at=now();
 IF (SELECT count(*) FROM public.unit_section_learning s JOIN public.classroom_publications p
      ON p.lesson_id='g12-u'||p_unit||'-'||s.skill AND p.version=s.lesson_version AND p.content_hash=s.content_hash
     WHERE s.user_id=p_user AND s.grade=12 AND s.unit=p_unit AND s.course_version=course
       AND s.completed_at IS NOT NULL)=6 THEN
  INSERT INTO public.unit_homework(user_id,grade,unit,course_version)
    VALUES(p_user,12,p_unit,course) ON CONFLICT DO NOTHING;
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.save_grade12_unit_section(uuid,integer,text,text,text,jsonb,boolean,boolean,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_grade12_unit_section(uuid,integer,text,text,text,jsonb,boolean,boolean,integer) TO service_role;
