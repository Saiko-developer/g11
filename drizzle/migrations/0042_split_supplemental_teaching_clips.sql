ALTER TABLE public.lesson_mp3_catalog ADD COLUMN split_source boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_split_teaching_clip(
  p_clip text, p_first text, p_second text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  original public.lesson_mp3_catalog;
  current_script text;
  new_segment text := gen_random_uuid()::text;
  new_clip text := 'teaching-extra-' || new_segment;
  position integer;
BEGIN
  IF p_first IS NULL OR p_second IS NULL OR p_first !~ '[^[:space:]]'
    OR p_second !~ '[^[:space:]]' OR char_length(p_first || p_second) > 20000 THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Choose a split point with narration on both sides.';
  END IF;

  SELECT * INTO original FROM public.lesson_mp3_catalog WHERE id = p_clip;
  IF NOT FOUND OR NOT starts_with(p_clip, 'teaching-extra-') OR original.authored_script IS NULL THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Choose an existing supplemental narration clip.';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(original.lesson_id, 0));
  SELECT * INTO original FROM public.lesson_mp3_catalog WHERE id = p_clip FOR UPDATE;
  IF NOT FOUND OR original.removed_from_lesson THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Reload Teaching Setup before splitting this clip.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.lesson_mp3_versions
    WHERE clip_id = p_clip AND status IN ('queued', 'generating', 'pending')
  ) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Finish or clear this clip’s active audio job or review before splitting it.';
  END IF;
  SELECT v.script_text INTO current_script FROM public.lesson_mp3_versions v
  WHERE v.clip_id = p_clip AND v.script_text IS NOT NULL
  ORDER BY v.created_at DESC, v.id DESC LIMIT 1;
  current_script := coalesce(original.script_draft, current_script, original.authored_script);
  IF current_script IS DISTINCT FROM (p_first || p_second) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'This narration changed. Reload it before splitting.';
  END IF;

  -- Normalize the sibling order, including removed clips so they can be restored in place.
  WITH siblings AS (
    SELECT id, row_number() OVER (ORDER BY segment_order, created_at, id)::integer AS number
    FROM public.lesson_mp3_catalog
    WHERE lesson_id = original.lesson_id AND starts_with(id, 'teaching-extra-')
      AND CASE WHEN starts_with(original.segment_id, 'title:')
        THEN segment_id = original.segment_id ELSE NOT starts_with(segment_id, 'title:') END
  ), anchor AS (SELECT number FROM siblings WHERE id = p_clip)
  UPDATE public.lesson_mp3_catalog c
  SET segment_order = s.number + CASE WHEN s.number > a.number THEN 1 ELSE 0 END
  FROM siblings s CROSS JOIN anchor a WHERE c.id = s.id;

  UPDATE public.lesson_mp3_catalog SET script_draft = p_first, split_source = true
  WHERE id = p_clip RETURNING segment_order INTO position;
  INSERT INTO public.lesson_mp3_catalog
    (id, grade, unit, lesson_id, section, segment_id, segment_order, script_hash, script_version, authored_script)
  VALUES (
    new_clip, original.grade, original.unit, original.lesson_id, original.section,
    CASE WHEN starts_with(original.segment_id, 'title:') THEN original.segment_id ELSE new_segment END,
    position + 1, encode(sha256(convert_to(new_clip || p_second, 'UTF8')), 'hex'),
    'supplemental-v1', p_second
  );
  RETURN new_clip;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_split_teaching_clip(text,text,text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_split_teaching_clip(text,text,text) TO service_role;
