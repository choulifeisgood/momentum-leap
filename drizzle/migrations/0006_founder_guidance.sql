create table public.studio_guidance_notes (
  id uuid primary key default gen_random_uuid(),
  body text not null check (char_length(body) between 1 and 6000),
  example text not null default '' check (char_length(example) <= 3000),
  source text not null default '' check (char_length(source) <= 400),
  status text not null default 'draft' check (status in ('draft','applied','archived')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update on public.studio_guidance_notes to authenticated;
grant all on public.studio_guidance_notes to service_role;
alter table public.studio_guidance_notes enable row level security;
create policy "Editors read guidance notes" on public.studio_guidance_notes for select to authenticated using ((select public.is_studio_editor()));
create policy "Editors add guidance notes" on public.studio_guidance_notes for insert to authenticated with check ((select public.is_studio_editor()) and created_by = (select auth.uid()));
create policy "Editors edit guidance notes" on public.studio_guidance_notes for update to authenticated using ((select public.is_studio_editor())) with check ((select public.is_studio_editor()));

create table public.studio_guidance (
  id uuid primary key default gen_random_uuid(),
  environment text not null check (environment in ('preview','published')),
  version integer not null,
  note text not null default '' check (char_length(note) <= 400),
  snapshot jsonb not null,
  is_active boolean not null default false,
  activated_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (environment, version)
);
create unique index studio_guidance_one_active_per_environment on public.studio_guidance(environment) where is_active;
grant select on public.studio_guidance to authenticated;
grant all on public.studio_guidance to service_role;
alter table public.studio_guidance enable row level security;
create policy "Editors read guidance versions" on public.studio_guidance for select to authenticated using ((select public.is_studio_editor()));

create or replace function public.apply_studio_guidance(env text, change_note text, guidance jsonb, note_ids uuid[])
returns integer language plpgsql security definer set search_path=public as $$
declare next_version integer;
begin
  if not public.is_studio_editor() then raise exception 'Founder or editor access required'; end if;
  if env not in ('preview','published') then raise exception 'Invalid environment'; end if;
  perform pg_advisory_xact_lock(918347);
  select coalesce(max(version),0)+1 into next_version from public.studio_guidance where environment=env;
  update public.studio_guidance set is_active=false where is_active and environment=env;
  insert into public.studio_guidance(environment,version,note,snapshot,is_active,activated_at,created_by)
    values(env,next_version,left(coalesce(change_note,''),400),guidance,true,now(),auth.uid());
  update public.studio_guidance_notes set status='applied', updated_at=now() where id = any(note_ids) and status='draft';
  return next_version;
end $$;
revoke execute on function public.apply_studio_guidance(text,text,jsonb,uuid[]) from public, anon;
grant execute on function public.apply_studio_guidance(text,text,jsonb,uuid[]) to authenticated, service_role;

create or replace function public.activate_studio_guidance(guidance_id uuid, turn_on boolean)
returns void language plpgsql security definer set search_path=public as $$
declare target public.studio_guidance;
begin
  if not public.is_studio_editor() then raise exception 'Founder or editor access required'; end if;
  perform pg_advisory_xact_lock(918347);
  select * into target from public.studio_guidance g where g.id=guidance_id;
  if target.id is null then raise exception 'Guidance version not found'; end if;
  update public.studio_guidance set is_active=false where is_active and environment=target.environment;
  if turn_on then update public.studio_guidance set is_active=true, activated_at=now() where id=guidance_id; end if;
end $$;
revoke execute on function public.activate_studio_guidance(uuid,boolean) from public, anon;
grant execute on function public.activate_studio_guidance(uuid,boolean) to authenticated, service_role;