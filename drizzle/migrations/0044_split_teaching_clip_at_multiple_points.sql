CREATE FUNCTION public.lesson_mp3_split_teaching_clip_parts(p_clip text, p_parts text[])
RETURNS text
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  part_count integer := cardinality(p_parts);
  first_continuation text;
BEGIN
  IF p_parts IS NULL OR array_ndims(p_parts) IS DISTINCT FROM 1 OR array_lower(p_parts, 1) IS DISTINCT FROM 1
    OR part_count NOT BETWEEN 2 AND 50 OR char_length(array_to_string(p_parts, '')) > 20000
    OR EXISTS (SELECT 1 FROM unnest(p_parts) AS parts(part) WHERE part IS NULL OR part !~ '[^[:space:]]') THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = 'Choose split points with narration between them.';
  END IF;

  -- Insert from the end to keep the continuations in reading order. All splits
  -- share a transaction and reuse the original function's locks and audio guards.
  FOR part_number IN REVERSE part_count..2 LOOP
    first_continuation := public.lesson_mp3_split_teaching_clip(
      p_clip, array_to_string(p_parts[1:part_number - 1], ''), p_parts[part_number]
    );
  END LOOP;
  RETURN first_continuation;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_split_teaching_clip_parts(text,text[]) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_split_teaching_clip_parts(text,text[]) TO service_role;
