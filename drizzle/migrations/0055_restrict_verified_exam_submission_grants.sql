REVOKE ALL ON public.mock_exam_verified_submissions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.mock_exam_verified_submissions TO service_role;