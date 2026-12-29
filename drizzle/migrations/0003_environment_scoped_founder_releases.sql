alter table public.studio_releases add column environment text not null default 'preview' check (environment in ('preview','published'));
drop index public.studio_releases_one_active;
create unique index studio_releases_one_active_per_environment on public.studio_releases(environment) where is_active;
create or replace function public.activate_studio_release(release_id uuid, turn_on boolean, event_action text)
returns void language plpgsql security invoker set search_path=public as $$
declare target public.studio_releases;
begin
  if not public.is_studio_editor() then raise exception 'Founder or editor access required'; end if;
  perform pg_advisory_xact_lock(918346);
  select * into target from public.studio_releases r where r.id=release_id;
  if target.id is null then raise exception 'Release not found'; end if;
  if event_action not in ('release','rollback','deactivate') then raise exception 'Invalid action'; end if;
  if turn_on and coalesce((target.metrics->>'total')::integer, 0) < 1 then raise exception 'Unseen evaluation is required'; end if;
  update public.studio_releases set is_active=false where is_active and environment=target.environment;
  if turn_on then update public.studio_releases set is_active=true, activated_at=now() where id=release_id; end if;
  insert into public.studio_release_events(release_id,action,actor) values(release_id,event_action,auth.uid());
end $$;
revoke execute on function public.activate_studio_release(uuid,boolean,text) from public,anon;
grant execute on function public.activate_studio_release(uuid,boolean,text) to authenticated,service_role;