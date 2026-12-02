ALTER TABLE public.lesson_mp3_catalog
  DROP CONSTRAINT lesson_mp3_catalog_script_draft_check,
  ADD CONSTRAINT lesson_mp3_catalog_script_draft_check
    CHECK (char_length(script_draft) BETWEEN 1 AND 20000);
