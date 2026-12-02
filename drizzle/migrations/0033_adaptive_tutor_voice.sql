-- Operational data only. Tutor scripts stay in existing conversation history.
ALTER TABLE public.lesson_mp3_control
  ADD COLUMN vox_tutor_streak integer NOT NULL DEFAULT 0,
  ADD COLUMN vox_fixed_waiting_until timestamptz;
UPDATE public.lesson_mp3_control SET vox_cloud_settings=vox_cloud_settings||'{"unlimitedTesting":true}'::jsonb
 WHERE id=1 AND vox_cloud_settings->>'dailyRequestLimit'='0' AND NOT (vox_cloud_settings ? 'unlimitedTesting');
--> statement-breakpoint
CREATE TABLE public.tutor_vox_jobs (
  id text PRIMARY KEY,
  owner_id uuid NOT NULL,
  reply_id uuid NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','complete','failed','cancelled')),
  token uuid,
  retry_after timestamptz,
  deadline timestamptz NOT NULL DEFAULT (now() + interval '20 seconds'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tutor_vox_jobs_queue ON public.tutor_vox_jobs(state, created_at);
CREATE INDEX tutor_vox_jobs_owner ON public.tutor_vox_jobs(owner_id, reply_id);
CREATE TABLE public.tutor_vox_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  owner_id uuid NOT NULL,
  reply_id uuid NOT NULL,
  kind text NOT NULL,
  elapsed_ms integer,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tutor_vox_events_today ON public.tutor_vox_events(created_at, kind);
CREATE INDEX tutor_vox_events_owner ON public.tutor_vox_events(owner_id, created_at);
ALTER TABLE public.tutor_vox_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tutor_vox_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tutor_vox_jobs, public.tutor_vox_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tutor_vox_jobs, public.tutor_vox_events TO service_role;
--> statement-breakpoint
CREATE FUNCTION public.tutor_vox_claim(p_id text,p_owner uuid,p_reply uuid,p_resume boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE job tutor_vox_jobs; lease uuid; state_result text;
BEGIN
 PERFORM pg_advisory_xact_lock(740931);
 UPDATE tutor_vox_jobs SET state='failed',updated_at=now()
 WHERE state='running' AND deadline<=now();
 UPDATE tutor_vox_jobs SET state='cancelled',updated_at=now()
 WHERE state='queued' AND deadline<=now();
 -- Each student may hold one queued or active chunk at a time.
 SELECT * INTO job FROM tutor_vox_jobs WHERE id=p_id;
 IF NOT FOUND THEN
   IF EXISTS (SELECT 1 FROM tutor_vox_jobs WHERE owner_id=p_owner AND state IN ('queued','running'))
   THEN RETURN jsonb_build_object('state','queued'); END IF;
   INSERT INTO tutor_vox_jobs(id,owner_id,reply_id) VALUES (p_id,p_owner,p_reply) RETURNING * INTO job;
 ELSIF job.owner_id<>p_owner OR job.reply_id<>p_reply THEN
   RETURN jsonb_build_object('state','failed');
 ELSIF job.state='cancelled' OR (job.state='failed' AND job.retry_after IS NOT NULL AND job.retry_after<=now()) THEN
   IF NOT p_resume THEN RETURN jsonb_build_object('state',job.state); END IF;
   IF EXISTS (SELECT 1 FROM tutor_vox_jobs WHERE owner_id=p_owner AND state IN ('queued','running'))
   THEN RETURN jsonb_build_object('state','queued'); END IF;
   UPDATE tutor_vox_jobs SET state='queued',retry_after=NULL,created_at=now() WHERE id=p_id;
 ELSIF job.state<>'queued' THEN
   RETURN jsonb_build_object('state',job.state);
 END IF;
 UPDATE tutor_vox_jobs SET deadline=now()+interval '20 seconds',updated_at=now() WHERE id=p_id;
 IF EXISTS (SELECT 1 FROM tutor_vox_jobs WHERE state='running')
   OR EXISTS (SELECT 1 FROM lesson_mp3_jobs WHERE engine='voxcpm2_cloud' AND state='running' AND lease_until>now())
   OR EXISTS (SELECT 1 FROM lesson_mp3_control WHERE id=1 AND
     (vox_cloud_next>now() OR (vox_tutor_streak>=2 AND vox_fixed_waiting_until>now())))
   OR p_id IS DISTINCT FROM (SELECT id FROM tutor_vox_jobs WHERE state='queued' ORDER BY created_at,id LIMIT 1)
 THEN RETURN jsonb_build_object('state','queued'); END IF;
 lease:=gen_random_uuid();
 UPDATE tutor_vox_jobs SET state='running',token=lease,deadline=now()+interval '7 minutes',updated_at=now()
 WHERE id=p_id;
 UPDATE lesson_mp3_control SET vox_tutor_streak=least(vox_tutor_streak+1,2) WHERE id=1;
 RETURN jsonb_build_object('state','claimed','token',lease);
END $$;
--> statement-breakpoint
CREATE FUNCTION public.tutor_vox_reserve(p_id text,p_token uuid,p_daily int,p_user_daily int,p_retry boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE job tutor_vox_jobs; today timestamptz:=date_trunc('day',now(),'Asia/Yangon');
BEGIN
 SELECT * INTO job FROM tutor_vox_jobs WHERE id=p_id AND token=p_token AND state='running' AND deadline>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF p_daily IS NOT NULL AND
   ((SELECT count(*) FROM lesson_mp3_events WHERE kind='vox_cloud_attempt' AND created_at>=today) +
    (SELECT count(*) FROM tutor_vox_events WHERE kind='submission' AND created_at>=today))>=p_daily
 THEN RETURN false; END IF;
 IF p_user_daily IS NOT NULL AND
   (SELECT count(*) FROM tutor_vox_events WHERE owner_id=job.owner_id AND kind='submission' AND created_at>=today)>=p_user_daily
 THEN RETURN false; END IF;
 INSERT INTO tutor_vox_events(owner_id,reply_id,kind) VALUES(job.owner_id,job.reply_id,'submission');
 IF p_retry THEN INSERT INTO tutor_vox_events(owner_id,reply_id,kind) VALUES(job.owner_id,job.reply_id,'retry'); END IF;
 RETURN true;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.tutor_vox_finish(p_id text,p_token uuid,p_success boolean,p_backoff int,p_elapsed int,p_safe_retry boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE job tutor_vox_jobs;
BEGIN
 UPDATE tutor_vox_jobs SET state=CASE WHEN p_success THEN 'complete' ELSE 'failed' END,updated_at=now(),
   retry_after=CASE WHEN NOT p_success AND p_safe_retry THEN now()+make_interval(secs=>least(greatest(p_backoff,2),3600)) END
 WHERE id=p_id AND token=p_token AND state='running' AND deadline>now() RETURNING * INTO job;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO tutor_vox_events(owner_id,reply_id,kind,elapsed_ms)
 VALUES(job.owner_id,job.reply_id,CASE WHEN p_success THEN 'success' ELSE 'failure' END,p_elapsed);
 IF p_backoff>0 THEN
    UPDATE lesson_mp3_control SET vox_cloud_next=greatest(vox_cloud_next,now()+make_interval(secs=>least(p_backoff,3600))) WHERE id=1;
 END IF;
 RETURN true;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.lesson_mp3_vox_cloud_claim(p_clips text[] DEFAULT NULL)
RETURNS SETOF public.lesson_mp3_jobs LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE j lesson_mp3_jobs; next_job uuid; draft text; saved text; current_hash text;
BEGIN
 PERFORM pg_advisory_xact_lock(740931);
 WITH expired AS (
   UPDATE lesson_mp3_jobs SET state='interrupted',lease_until=NULL,updated_at=now()
   WHERE engine='voxcpm2_cloud' AND state='running' AND lease_until<=now()
   RETURNING version_id
 )
 UPDATE lesson_mp3_versions SET status='failed',last_error='Worker interrupted. Resume checks stored audio.',updated_at=now()
 WHERE id IN (SELECT version_id FROM expired) AND status='generating';
 IF EXISTS (SELECT 1 FROM lesson_mp3_jobs q JOIN lesson_mp3_catalog c ON c.id=q.clip_id
   JOIN lesson_mp3_versions v ON v.id=q.version_id AND v.clip_id=c.id
   WHERE q.engine='voxcpm2_cloud' AND q.state='queued' AND v.status='queued'
   AND NOT c.removed_from_lesson AND (p_clips IS NULL OR q.clip_id=ANY(p_clips))) THEN
   UPDATE lesson_mp3_control SET vox_fixed_waiting_until=now()+interval '20 seconds' WHERE id=1;
 END IF;
 IF EXISTS (SELECT 1 FROM tutor_vox_jobs WHERE state='running' AND deadline>now())
   OR (EXISTS (SELECT 1 FROM tutor_vox_jobs WHERE state='queued' AND deadline>now()) AND
       EXISTS (SELECT 1 FROM lesson_mp3_control WHERE id=1 AND vox_tutor_streak<2))
   OR EXISTS (SELECT 1 FROM lesson_mp3_jobs WHERE engine='voxcpm2_cloud' AND state='running')
   OR EXISTS (SELECT 1 FROM lesson_mp3_control WHERE id=1 AND vox_cloud_next>now()) THEN RETURN; END IF;
 SELECT q.id,c.script_draft,c.script_hash INTO next_job,draft,current_hash
 FROM lesson_mp3_jobs q JOIN lesson_mp3_catalog c ON c.id=q.clip_id
 JOIN lesson_mp3_versions v ON v.id=q.version_id AND v.clip_id=c.id
 WHERE q.engine='voxcpm2_cloud' AND q.state='queued' AND v.status='queued'
   AND NOT c.removed_from_lesson AND (p_clips IS NULL OR q.clip_id=ANY(p_clips))
 ORDER BY c.grade,c.unit,c.lesson_id,c.segment_order,q.created_at
 FOR UPDATE OF q,c,v SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE lesson_mp3_control SET vox_tutor_streak=0,vox_fixed_waiting_until=NULL WHERE id=1;
 UPDATE lesson_mp3_jobs SET state='running',token=gen_random_uuid(),lease_until=now()+interval '8 minutes',
   attempts=attempts+1,progress=0,updated_at=now() WHERE id=next_job RETURNING * INTO j;
 SELECT script_text INTO saved FROM lesson_mp3_versions
 WHERE clip_id=j.clip_id AND id<>j.version_id AND script_hash=current_hash AND script_text IS NOT NULL
 ORDER BY created_at DESC,id DESC LIMIT 1;
 UPDATE lesson_mp3_versions SET status='generating',last_error=NULL,updated_at=now(),
   script_text=COALESCE(draft,script_text,saved),
   script_version=CASE WHEN COALESCE(draft,script_text,saved) IS NOT NULL
     AND script_text IS DISTINCT FROM COALESCE(draft,script_text,saved)
     THEN 'edited-'||gen_random_uuid() ELSE script_version END
 WHERE id=j.version_id;
 IF draft IS NOT NULL THEN
   UPDATE lesson_mp3_catalog SET script_draft=NULL WHERE id=j.clip_id;
 END IF;
 RETURN NEXT j;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.lesson_mp3_vox_cloud_reserve(p_job uuid,p_token uuid,p_daily int)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE owner_version uuid;
BEGIN
 SELECT version_id INTO owner_version FROM lesson_mp3_jobs
 WHERE id=p_job AND token=p_token AND state='running' AND engine='voxcpm2_cloud' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF ((SELECT count(*) FROM lesson_mp3_events WHERE kind='vox_cloud_attempt'
   AND created_at>=date_trunc('day',now(),'Asia/Yangon')) +
   (SELECT count(*) FROM tutor_vox_events WHERE kind='submission'
    AND created_at>=date_trunc('day',now(),'Asia/Yangon')))>=p_daily THEN RETURN false; END IF;
 INSERT INTO lesson_mp3_events(version_id,kind,provider,model)
 VALUES(owner_version,'vox_cloud_attempt','voxcpm2_cloud','OpenBMB VoxCPM2');
 RETURN true;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.tutor_vox_claim(text,uuid,uuid,boolean), public.tutor_vox_reserve(text,uuid,int,int,boolean),
 public.tutor_vox_finish(text,uuid,boolean,int,int,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tutor_vox_claim(text,uuid,uuid,boolean), public.tutor_vox_reserve(text,uuid,int,int,boolean),
 public.tutor_vox_finish(text,uuid,boolean,int,int,boolean) TO service_role;
--> statement-breakpoint
CREATE UNIQUE INDEX tutor_vox_events_reply_metric ON public.tutor_vox_events(owner_id,reply_id,kind)
 WHERE kind IN ('first_play','brain_ready','response_ready','playback_complete');
CREATE FUNCTION public.tutor_vox_admin(p_settings jsonb DEFAULT NULL,p_cancel boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE cfg jsonb; today timestamptz:=date_trunc('day',now(),'Asia/Yangon'); result jsonb;
BEGIN
 IF p_settings IS NOT NULL OR p_cancel THEN PERFORM pg_advisory_xact_lock(740931); END IF;
 IF p_settings IS NOT NULL THEN
   UPDATE lesson_mp3_control SET vox_cloud_settings=vox_cloud_settings||p_settings WHERE id=1;
 END IF;
 IF p_cancel THEN
   UPDATE tutor_vox_jobs SET state='cancelled',updated_at=now() WHERE state='queued';
 END IF;
 SELECT vox_cloud_settings INTO cfg FROM lesson_mp3_control WHERE id=1;
 WITH tutor AS (
   SELECT kind,count(*) AS count,round(avg(elapsed_ms)) AS average_ms FROM tutor_vox_events
   WHERE created_at>=today GROUP BY kind
 ), fixed AS (
   SELECT kind,count(*) AS count,round(avg(CASE WHEN kind='vox_cloud_render_ms' THEN detail::integer END)) AS average_ms
   FROM lesson_mp3_events WHERE created_at>=today AND kind IN
     ('vox_cloud_attempt','vox_cloud_ready','vox_cloud_failed','vox_cloud_retry','vox_cloud_rate_limit',
      'vox_cloud_busy','vox_cloud_render_ms','vox_cloud_cache_hit') GROUP BY kind
 )
 SELECT jsonb_build_object(
   'settings',jsonb_build_object('tutorEnabled',coalesce(cfg->'tutorEnabled','false'),
     'unlimitedTesting',coalesce(cfg->'unlimitedTesting',to_jsonb(coalesce((cfg->>'dailyRequestLimit')::int=0,false))),
     'dailyRequestLimit',greatest(coalesce((cfg->>'dailyRequestLimit')::int,12),1),
     'tutorDailyPerUser',coalesce(cfg->'tutorDailyPerUser','12')),
   'tutor',coalesce((SELECT jsonb_object_agg(kind,jsonb_build_object('count',count,'average_ms',average_ms)) FROM tutor),'{}'),
   'fixed',coalesce((SELECT jsonb_object_agg(kind,jsonb_build_object('count',count,'average_ms',average_ms)) FROM fixed),'{}'),
   'submissionsPerReply',(SELECT round(avg(submissions),2) FROM (
     SELECT count(*) AS submissions FROM tutor_vox_events
     WHERE kind='submission' AND created_at>=today GROUP BY reply_id
   ) AS reply),
   'tutorQueued',(SELECT count(*) FROM tutor_vox_jobs WHERE state='queued' AND deadline>now()),
   'tutorActive',(SELECT count(*) FROM tutor_vox_jobs WHERE state='running' AND deadline>now()),
   'fixedQueued',(SELECT count(*) FROM lesson_mp3_jobs WHERE engine='voxcpm2_cloud' AND state='queued'),
   'fixedActive',(SELECT count(*) FROM lesson_mp3_jobs WHERE engine='voxcpm2_cloud' AND state='running' AND lease_until>now())
 ) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.tutor_vox_admin(jsonb,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.tutor_vox_admin(jsonb,boolean) TO service_role;
