DO $$
BEGIN
  IF to_regprocedure('public.lesson_mp3_split_teaching_clip_parts(text,text[])') IS NULL THEN
    RAISE EXCEPTION 'lesson_mp3_split_teaching_clip_parts is missing';
  END IF;
  IF has_function_privilege('authenticated', 'public.lesson_mp3_split_teaching_clip_parts(text,text[])', 'EXECUTE')
    OR has_function_privilege('anon', 'public.lesson_mp3_split_teaching_clip_parts(text,text[])', 'EXECUTE') THEN
    RAISE EXCEPTION 'multi-split function must be service_role only';
  END IF;
END
$$;