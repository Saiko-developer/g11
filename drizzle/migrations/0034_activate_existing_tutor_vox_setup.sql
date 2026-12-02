COMMENT ON TABLE public.tutor_vox_jobs IS 'Private authenticated Tutor VoxCPM2 voice queue; accessed only by server-side service-role handlers.';
COMMENT ON TABLE public.tutor_vox_events IS 'Private Tutor VoxCPM2 operational metrics; accessed only by server-side service-role handlers.';
GRANT USAGE, SELECT ON SEQUENCE public.tutor_vox_events_id_seq TO service_role;