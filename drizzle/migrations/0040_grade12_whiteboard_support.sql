-- Presentation-only review. Narration, audio versions and student data are unchanged.
CREATE TABLE public.grade12_classroom_board_support (
 clip_id text NOT NULL REFERENCES public.lesson_mp3_catalog(id),
 narration_hash text NOT NULL CHECK (narration_hash ~ '^[a-f0-9]{64}$'),
 unit integer NOT NULL CHECK (unit BETWEEN 1 AND 12),
 section text NOT NULL CHECK (section IN ('reading','vocabulary','grammar','listening','speaking','writing')),
 support jsonb NOT NULL CHECK (jsonb_typeof(support) = 'object'),
 reviewed_by uuid NOT NULL,
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (clip_id,narration_hash)
);
--> statement-breakpoint
CREATE INDEX grade12_board_support_section_idx ON public.grade12_classroom_board_support(unit, section);
--> statement-breakpoint
ALTER TABLE public.grade12_classroom_board_support ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
REVOKE ALL ON public.grade12_classroom_board_support FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT SELECT,INSERT,UPDATE ON public.grade12_classroom_board_support TO service_role;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.save_classroom_progress(p_user uuid,p_lesson text,p_version text,p_cursor integer,p_offset double precision,p_completed integer[],p_revision integer,p_steps integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.classroom_progress; merged integer[];
BEGIN
 IF p_user IS NULL OR (p_lesson NOT IN ('g10-u1-reading','g11-u1-reading','g10-u1-vocabulary','g10-u1-listening','g10-u1-speaking') AND p_lesson !~ '^g12-u1-(reading|vocabulary|grammar|listening|speaking|writing)$' AND p_lesson !~ '^g(10|11)-u([1-9]|1[0-2])-(grammar|writing)$' AND p_lesson !~ '^g12-u([1-9]|1[0-2])-(reading|vocabulary|grammar|listening|speaking|writing)-board$') OR p_steps NOT BETWEEN 1 AND 1000
 OR p_cursor NOT BETWEEN 0 AND p_steps-1 OR NOT(p_offset>=0 AND p_offset<=3600)
 OR cardinality(p_completed)>p_steps OR EXISTS(SELECT 1 FROM unnest(p_completed) x WHERE x IS NULL OR x<0 OR x>=p_steps) THEN RAISE EXCEPTION 'Invalid progress'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('classroom:'||p_user::text||p_lesson||p_version,0));
 SELECT * INTO r FROM public.classroom_progress WHERE user_id=p_user AND lesson_id=p_lesson AND version=p_version;
 IF COALESCE(r.revision,0)<>p_revision THEN RETURN jsonb_build_object('ok',false,'reason','stale'); END IF;
 SELECT COALESCE(array_agg(DISTINCT x ORDER BY x),'{}') INTO merged FROM unnest(COALESCE(r.completed,'{}')||p_completed) x;
 INSERT INTO public.classroom_progress(user_id,lesson_id,version,cursor,audio_offset,completed,revision)
 VALUES(p_user,p_lesson,p_version,p_cursor,p_offset,merged,p_revision+1)
 ON CONFLICT(user_id,lesson_id,version) DO UPDATE SET cursor=EXCLUDED.cursor,audio_offset=EXCLUDED.audio_offset,completed=EXCLUDED.completed,revision=EXCLUDED.revision,updated_at=now();
 RETURN jsonb_build_object('ok',true,'revision',p_revision+1,'completed',merged);
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.save_classroom_progress(uuid,text,text,integer,double precision,integer[],integer,integer) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.save_classroom_progress(uuid,text,text,integer,double precision,integer[],integer,integer) TO service_role;
