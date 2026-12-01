ALTER TABLE public.lesson_mp3_jobs
  DROP CONSTRAINT lesson_mp3_jobs_engine_check,
  ADD CONSTRAINT lesson_mp3_jobs_engine_check CHECK (engine IN ('gemini','voxcpm2','voxcpm2_cloud')),
  ADD COLUMN vox_cloud_settings jsonb;
--> statement-breakpoint
ALTER TABLE public.lesson_mp3_control ADD COLUMN vox_cloud_settings jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN vox_cloud_next timestamptz;
--> statement-breakpoint
CREATE UNIQUE INDEX lesson_mp3_vox_cloud_worker ON public.lesson_mp3_jobs (engine)
  WHERE engine='voxcpm2_cloud' AND state='running';
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_vox_cloud_enqueue(p_clip text,p_user uuid,p_regenerate boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE c lesson_mp3_catalog; v uuid; settings jsonb; existing_engine text;
BEGIN
 SELECT * INTO STRICT c FROM lesson_mp3_catalog WHERE id=p_clip FOR UPDATE;
 IF c.removed_from_lesson THEN RAISE EXCEPTION 'Clip is removed'; END IF;
 SELECT av.id,j.engine INTO v,existing_engine FROM lesson_mp3_versions av
 LEFT JOIN lesson_mp3_jobs j ON j.version_id=av.id WHERE av.clip_id=p_clip
   AND av.status IN ('queued','generating','pending') LIMIT 1;
 IF v IS NOT NULL THEN
   IF existing_engine='voxcpm2_cloud' THEN RETURN v; END IF;
   RAISE EXCEPTION 'Clip already has an active version';
 END IF;
 IF c.approved_version IS NOT NULL AND NOT p_regenerate AND c.script_draft IS NULL THEN
   RETURN c.approved_version;
 END IF;
 SELECT vox_cloud_settings INTO STRICT settings FROM lesson_mp3_control WHERE id=1;
 INSERT INTO lesson_mp3_versions(clip_id,script_hash,script_version,created_by,voice,provider,model)
 VALUES(p_clip,c.script_hash,c.script_version,p_user,'VoxCPM2 Cloud API','voxcpm2_cloud','OpenBMB VoxCPM2') RETURNING id INTO v;
 INSERT INTO lesson_mp3_jobs(version_id,clip_id,regenerate,engine,vox_cloud_settings)
 VALUES(v,p_clip,p_regenerate,'voxcpm2_cloud',settings);
 RETURN v;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_vox_cloud_claim(p_clips text[] DEFAULT NULL)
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
 IF EXISTS (SELECT 1 FROM lesson_mp3_jobs WHERE engine='voxcpm2_cloud' AND state='running')
   OR EXISTS (SELECT 1 FROM lesson_mp3_control WHERE id=1 AND vox_cloud_next>now()) THEN RETURN; END IF;
 SELECT q.id,c.script_draft,c.script_hash INTO next_job,draft,current_hash
 FROM lesson_mp3_jobs q JOIN lesson_mp3_catalog c ON c.id=q.clip_id
 JOIN lesson_mp3_versions v ON v.id=q.version_id AND v.clip_id=c.id
 WHERE q.engine='voxcpm2_cloud' AND q.state='queued' AND v.status='queued'
   AND NOT c.removed_from_lesson AND (p_clips IS NULL OR q.clip_id=ANY(p_clips))
 ORDER BY c.grade,c.unit,c.lesson_id,c.segment_order,q.created_at
 FOR UPDATE OF q,c,v SKIP LOCKED LIMIT 1;
 IF NOT FOUND THEN RETURN; END IF;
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
CREATE FUNCTION public.lesson_mp3_vox_cloud_step(p_job uuid,p_token uuid,p_patch jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE j lesson_mp3_jobs; next_status text;
BEGIN
 SELECT * INTO j FROM lesson_mp3_jobs WHERE id=p_job AND token=p_token AND state='running'
   AND engine='voxcpm2_cloud' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 next_status:=coalesce(p_patch->>'status','generating');
 UPDATE lesson_mp3_versions SET status=next_status,last_error=p_patch->>'error',
   storage_path=coalesce(p_patch->>'storage_path',storage_path),bytes=coalesce((p_patch->>'bytes')::bigint,bytes),
   duration=coalesce((p_patch->>'duration')::double precision,duration),updated_at=now() WHERE id=j.version_id;
 UPDATE lesson_mp3_jobs SET state=CASE next_status WHEN 'pending' THEN 'complete' WHEN 'failed' THEN 'failed' ELSE state END,
   lease_until=CASE WHEN next_status IN ('pending','failed') THEN NULL ELSE lease_until END,
   progress=coalesce((p_patch->>'progress')::integer,progress),updated_at=now() WHERE id=p_job;
 IF p_patch ? 'backoff' THEN
   UPDATE lesson_mp3_control SET vox_cloud_next=now()+make_interval(secs=>(p_patch->>'backoff')::int)
   WHERE id=1;
 END IF;
 RETURN true;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_vox_cloud_reserve(p_job uuid,p_token uuid,p_daily int)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE owner_version uuid;
BEGIN
 SELECT version_id INTO owner_version FROM lesson_mp3_jobs
 WHERE id=p_job AND token=p_token AND state='running' AND engine='voxcpm2_cloud' AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF (SELECT count(*) FROM lesson_mp3_events WHERE kind='vox_cloud_attempt'
   AND created_at>=date_trunc('day',now(),'Asia/Yangon'))>=p_daily THEN RETURN false; END IF;
 INSERT INTO lesson_mp3_events(version_id,kind,provider,model)
 VALUES(owner_version,'vox_cloud_attempt','voxcpm2_cloud','OpenBMB VoxCPM2');
 RETURN true;
END $$;
--> statement-breakpoint
CREATE FUNCTION public.lesson_mp3_vox_cloud_requeue(p_version uuid,p_generate boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE clip text;
BEGIN
 SELECT clip_id INTO clip FROM lesson_mp3_jobs WHERE version_id=p_version AND engine='voxcpm2_cloud';
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM 1 FROM lesson_mp3_catalog WHERE id=clip AND NOT removed_from_lesson FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM lesson_mp3_versions WHERE clip_id=clip AND status IN ('queued','pending','generating'))
 THEN RETURN false; END IF;
 UPDATE lesson_mp3_jobs SET state='queued',allow_generation=p_generate,token=NULL,lease_until=NULL,updated_at=now()
 WHERE version_id=p_version AND engine='voxcpm2_cloud' AND state IN ('failed','interrupted');
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE lesson_mp3_versions SET status='queued',last_error=NULL,updated_at=now() WHERE id=p_version;
 RETURN true;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.lesson_mp3_vox_cloud_enqueue(text,uuid,boolean), public.lesson_mp3_vox_cloud_claim(text[]),
 public.lesson_mp3_vox_cloud_step(uuid,uuid,jsonb), public.lesson_mp3_vox_cloud_reserve(uuid,uuid,int),
 public.lesson_mp3_vox_cloud_requeue(uuid,boolean) FROM PUBLIC,anon,authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.lesson_mp3_vox_cloud_enqueue(text,uuid,boolean), public.lesson_mp3_vox_cloud_claim(text[]),
 public.lesson_mp3_vox_cloud_step(uuid,uuid,jsonb), public.lesson_mp3_vox_cloud_reserve(uuid,uuid,int),
 public.lesson_mp3_vox_cloud_requeue(uuid,boolean) TO service_role;
