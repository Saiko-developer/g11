-- Inserting narration changes placement only. IDs, scripts, hashes, approved
-- versions, whiteboard support, audio assets and existing progress are untouched.
CREATE FUNCTION public.lesson_mp3_insert_teaching_clip(
  p_grade integer, p_unit integer, p_section text, p_anchor text, p_side text, p_script text
) RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  anchor public.lesson_mp3_catalog;
  clip_lesson text := format('g%s-u%s-%s-supplemental', p_grade, p_unit, p_section);
  new_segment text := gen_random_uuid()::text;
  new_clip text := 'teaching-extra-inserted-' || new_segment;
  insert_position integer;
BEGIN
  IF p_grade IS NULL OR p_grade NOT IN (10, 11, 12)
    OR p_unit IS NULL OR p_unit NOT BETWEEN 1 AND 12
    OR p_section IS NULL OR p_section NOT IN ('reading','vocabulary','grammar','listening','speaking','writing')
    OR p_anchor IS NULL OR NOT starts_with(p_anchor, 'teaching-extra-')
    OR p_side IS NULL OR p_side NOT IN ('before','after')
    OR p_script IS NULL OR char_length(btrim(p_script)) NOT BETWEEN 1 AND 20000 THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Choose an existing supplemental clip and enter narration.';
  END IF;

  -- Serialize with the existing append and split operations for this section.
  PERFORM pg_advisory_xact_lock(hashtextextended(clip_lesson, 0));
  SELECT * INTO anchor FROM public.lesson_mp3_catalog
  WHERE id = p_anchor AND lesson_id = clip_lesson AND grade = p_grade
    AND unit = p_unit AND section = p_section AND authored_script IS NOT NULL
    AND NOT removed_from_lesson
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'The selected clip is no longer in this section. Reload Teaching Setup.';
  END IF;

  -- Preserve the same sibling order used by the catalog and the split RPC,
  -- including removed clips so that restoring them retains their position.
  WITH siblings AS (
    SELECT id, row_number() OVER (ORDER BY segment_order, created_at, id)::integer AS number
    FROM public.lesson_mp3_catalog
    WHERE lesson_id = clip_lesson AND grade = p_grade AND unit = p_unit AND section = p_section
      AND starts_with(id, 'teaching-extra-')
      AND CASE WHEN starts_with(anchor.segment_id, 'title:')
        THEN segment_id = anchor.segment_id ELSE NOT starts_with(segment_id, 'title:') END
  )
  SELECT number + CASE WHEN p_side = 'after' THEN 1 ELSE 0 END
  INTO insert_position FROM siblings WHERE id = p_anchor;

  WITH siblings AS (
    SELECT id, row_number() OVER (ORDER BY segment_order, created_at, id)::integer AS number
    FROM public.lesson_mp3_catalog
    WHERE lesson_id = clip_lesson AND grade = p_grade AND unit = p_unit AND section = p_section
      AND starts_with(id, 'teaching-extra-')
      AND CASE WHEN starts_with(anchor.segment_id, 'title:')
        THEN segment_id = anchor.segment_id ELSE NOT starts_with(segment_id, 'title:') END
  ), placed AS (
    SELECT id, number + CASE WHEN number >= insert_position THEN 1 ELSE 0 END AS position
    FROM siblings
  )
  UPDATE public.lesson_mp3_catalog c SET segment_order = p.position
  FROM placed p WHERE c.id = p.id AND c.segment_order IS DISTINCT FROM p.position;

  INSERT INTO public.lesson_mp3_catalog
    (id, grade, unit, lesson_id, section, segment_id, segment_order, script_hash, script_version, authored_script)
  VALUES (new_clip, p_grade, p_unit, clip_lesson, p_section,
    CASE WHEN starts_with(anchor.segment_id, 'title:') THEN anchor.segment_id ELSE new_segment END,
    insert_position, encode(sha256(convert_to(new_clip || btrim(p_script), 'UTF8')), 'hex'),
    'supplemental-v1', btrim(p_script));
  RETURN new_clip;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_insert_teaching_clip(integer,integer,text,text,text,text) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_insert_teaching_clip(integer,integer,text,text,text,text) TO service_role;
