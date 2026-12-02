-- Private working copies. Published classrooms retain their existing script and recording.
CREATE TABLE public.classroom_script_drafts (
  lesson_id text PRIMARY KEY CHECK (lesson_id ~ '^g12-u1-(reading|vocabulary|listening|speaking|writing)$'),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  narration jsonb NOT NULL CHECK (jsonb_typeof(narration) = 'array' AND jsonb_array_length(narration) BETWEEN 1 AND 1000),
  reviewed_revision uuid,
  reviewed_narration jsonb,
  reviewed_by uuid,
  reviewed_at timestamptz,
  prepared_revision uuid,
  saved_by uuid NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.classroom_script_drafts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.classroom_script_drafts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.classroom_script_drafts TO service_role;
ALTER TABLE public.classroom_publications ADD COLUMN audio_versions uuid[];
--> statement-breakpoint
CREATE FUNCTION public.classroom_teaching_audio(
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
      AND segment_order = clip.i AND NOT removed_from_lesson FOR UPDATE;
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
