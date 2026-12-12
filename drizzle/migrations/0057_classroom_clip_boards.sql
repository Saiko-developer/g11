CREATE TABLE public.classroom_clip_boards (
  clip_id text NOT NULL REFERENCES public.lesson_mp3_catalog(id),
  narration_hash text NOT NULL CHECK (narration_hash ~ '^[a-f0-9]{64}$'),
  grade smallint NOT NULL CHECK (grade IN (10,11)),
  lesson_id text NOT NULL,
  state text NOT NULL CHECK (state IN ('draft','approved')),
  support jsonb NOT NULL CHECK (jsonb_typeof(support) = 'object'),
  recorded_by uuid NOT NULL,
  PRIMARY KEY (clip_id,narration_hash,state)
);
CREATE INDEX classroom_clip_boards_lesson_idx ON public.classroom_clip_boards(grade,lesson_id,state);
ALTER TABLE public.classroom_clip_boards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.classroom_clip_boards FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.classroom_clip_boards TO service_role;
