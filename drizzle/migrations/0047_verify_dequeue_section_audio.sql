DO $$
BEGIN
  IF to_regprocedure('public.lesson_mp3_dequeue_section(integer,integer,text,text)') IS NULL THEN
    RAISE EXCEPTION 'lesson_mp3_dequeue_section is missing';
  END IF;
END $$;