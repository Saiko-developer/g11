-- Supplemental narration lives beside the canonical catalog. Its baseline text
-- remains available after the worker consumes a pending edited script.
ALTER TABLE public.lesson_mp3_catalog
  ADD COLUMN authored_script text CHECK (char_length(authored_script) BETWEEN 1 AND 20000);
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_add_teaching_clip(
  p_grade integer, p_unit integer, p_section text, p_script text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  clip_segment text := gen_random_uuid()::text;
  clip_id text := 'teaching-extra-' || clip_segment;
  clip_lesson text := format('g%s-u%s-%s-supplemental', p_grade, p_unit, p_section);
  next_order integer;
BEGIN
  IF p_grade IS NULL OR p_grade NOT IN (10, 11, 12)
    OR p_unit IS NULL OR p_unit NOT BETWEEN 1 AND 12
    OR p_section IS NULL OR p_section NOT IN ('reading','vocabulary','grammar','listening','speaking','writing')
    OR p_script IS NULL OR char_length(btrim(p_script)) NOT BETWEEN 1 AND 20000 THEN
    RAISE EXCEPTION 'Invalid grade, unit, section or narration.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(clip_lesson, 0));
  SELECT coalesce(max(segment_order), 0) + 1 INTO next_order
  FROM public.lesson_mp3_catalog WHERE lesson_id = clip_lesson;
  INSERT INTO public.lesson_mp3_catalog
    (id, grade, unit, lesson_id, section, segment_id, segment_order, script_hash, script_version, authored_script)
  VALUES
    (clip_id, p_grade, p_unit, clip_lesson, p_section, clip_segment, next_order,
     encode(sha256(convert_to(clip_id || p_script, 'UTF8')), 'hex'), 'supplemental-v1', btrim(p_script));
  RETURN clip_id;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_add_teaching_clip(integer,integer,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lesson_mp3_add_teaching_clip(integer,integer,text,text) TO service_role;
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
    WHERE id = clip.id AND lesson_id = p_lesson AND grade = 12 AND unit = 1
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
-- A retired clip must not start a new Gemini job. Queued work remains recoverable.
CREATE OR REPLACE FUNCTION public.lesson_mp3_claim_cloud(p_clips text[])
RETURNS SETOF public.lesson_mp3_jobs LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE c lesson_mp3_control; j lesson_mp3_jobs;
BEGIN
 SELECT * INTO c FROM lesson_mp3_control WHERE id=1 FOR UPDATE;
 IF c.lease_until>now() OR c.blocked_until>now() OR c.next_request_at>now() THEN RETURN; END IF;
 UPDATE lesson_mp3_jobs SET state='interrupted',updated_at=now()
 WHERE engine='gemini' AND state='running' AND lease_until<now();
 UPDATE lesson_mp3_versions v SET status='failed',last_error='Worker interrupted; resume checks stored audio before any new request',updated_at=now()
 FROM lesson_mp3_jobs j2 WHERE j2.version_id=v.id AND j2.engine='gemini' AND j2.state='interrupted' AND v.status='generating';
 SELECT job.* INTO j FROM lesson_mp3_jobs job
 JOIN lesson_mp3_catalog clip ON clip.id = job.clip_id
 WHERE job.engine='gemini' AND job.state='queued' AND NOT clip.removed_from_lesson
   AND (p_clips IS NULL OR job.clip_id=ANY(p_clips))
 ORDER BY job.created_at FOR UPDATE OF job SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE lesson_mp3_jobs SET state='running',token=gen_random_uuid(),lease_until=now()+interval '10 minutes',attempts=attempts+1,updated_at=now() WHERE id=j.id RETURNING * INTO j;
 UPDATE lesson_mp3_control SET lease_until=j.lease_until WHERE id=1;
 UPDATE lesson_mp3_versions SET status='generating',last_error=NULL,updated_at=now() WHERE id=j.version_id;
 RETURN NEXT j;
END $$;
