CREATE TABLE public.mock_exam_verified_submissions (
 paper_id uuid PRIMARY KEY REFERENCES public.exam_generations(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 submitted_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.mock_exam_verified_submissions TO service_role;
ALTER TABLE public.mock_exam_verified_submissions ENABLE ROW LEVEL SECURITY;
CREATE INDEX mock_exam_verified_submissions_user ON public.mock_exam_verified_submissions(user_id);

CREATE FUNCTION public.mock_exam_papers(p_id uuid DEFAULT NULL, p_unit integer DEFAULT NULL, p_config text DEFAULT NULL, p_since timestamptz DEFAULT NULL, p_after uuid DEFAULT NULL, p_limit integer DEFAULT 12)
RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT jsonb_build_object('id',e.id,'unit',e.unit,'user_id',e.user_id,'created_at',e.created_at,
 'answersUnlocked', gate.unlocked, 'unlockAt', gate.unlock_at,
 'paper', CASE WHEN gate.unlocked THEN e.paper ELSE public.academy_exam_questions(e.paper) END)
 FROM public.exam_generations e
 CROSS JOIN LATERAL (SELECT e.created_at + make_interval(secs =>
  CASE WHEN jsonb_typeof(e.paper->'durationMinutes')='number' AND (e.paper->>'durationMinutes')::numeric > 0
  THEN least((e.paper->>'durationMinutes')::numeric,1440)::double precision * 30 ELSE 1800 END) AS unlock_at) timing
 CROSS JOIN LATERAL (SELECT timing.unlock_at,
   (e.paper->>'configKey' LIKE '%|practice-set:%' OR public.is_admin(auth.uid()) OR public.has_role(auth.uid(),'teacher') OR now() >= timing.unlock_at OR EXISTS (
    SELECT 1 FROM public.mock_exam_verified_submissions s WHERE s.paper_id=e.id AND s.user_id=auth.uid()
   )) IS TRUE AS unlocked) gate
 WHERE auth.uid() IS NOT NULL AND e.user_id=auth.uid()
 AND (p_id IS NULL OR e.id=p_id) AND (p_unit IS NULL OR e.unit=p_unit)
 AND (p_config IS NULL OR e.paper->>'configKey'=p_config)
 AND (p_since IS NULL OR e.created_at>=p_since) AND (p_after IS NULL OR e.id>p_after)
 ORDER BY CASE WHEN p_after IS NOT NULL OR (p_id IS NULL AND p_config IS NULL) THEN e.id END ASC, e.created_at DESC, e.id
 LIMIT greatest(1,least(coalesce(p_limit,12),100));
$$;
REVOKE ALL ON FUNCTION public.mock_exam_papers(uuid,integer,text,timestamptz,uuid,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mock_exam_papers(uuid,integer,text,timestamptz,uuid,integer) TO authenticated, service_role;
REVOKE SELECT ON public.exam_generations FROM PUBLIC, anon, authenticated;
REVOKE SELECT(paper) ON public.exam_generations FROM PUBLIC, anon, authenticated;
GRANT SELECT(id,user_id,unit,created_at) ON public.exam_generations TO authenticated;
GRANT ALL ON public.exam_generations TO service_role;