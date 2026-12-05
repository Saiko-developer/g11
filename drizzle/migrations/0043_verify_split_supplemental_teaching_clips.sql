DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='lesson_mp3_catalog' AND column_name='split_source') THEN
    RAISE EXCEPTION 'split_source column missing';
  END IF;
  IF to_regprocedure('public.lesson_mp3_split_teaching_clip(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'split function missing';
  END IF;
END $$;