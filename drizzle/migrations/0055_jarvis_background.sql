-- Durable authorization; existing missions remain manual by default.
alter table public.jarvis_tasks add column if not exists background_remaining integer not null default 0 check (background_remaining between 0 and 10000);
alter table public.jarvis_tasks add column if not exists background_until timestamptz;
create index if not exists jarvis_background_queue on public.jarvis_tasks(updated_at) where background_remaining > 0;

-- Worker is a trusted server caller; fail closed for missing or inactive profiles.
create or replace function public.jarvis_worker_admin_allowed(p_owner uuid)
returns boolean language sql stable security invoker set search_path = ''
as $$ select exists(select 1 from public.profiles p where p.id=p_owner and p.status='active') and coalesce(public.is_admin(p_owner),false) $$;
revoke all on function public.jarvis_worker_admin_allowed(uuid) from public,anon,authenticated;
grant execute on function public.jarvis_worker_admin_allowed(uuid) to service_role;
