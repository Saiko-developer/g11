DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'lesson_mp3_catalog' AND column_name = 'authored_script') THEN
    RAISE EXCEPTION 'Migration 0038 authored_script field is missing';
  END IF;
  IF to_regprocedure('public.lesson_mp3_add_teaching_clip(integer,integer,text,text)') IS NULL THEN
    RAISE EXCEPTION 'Migration 0038 supplemental clip function is missing';
  END IF;
END $$;