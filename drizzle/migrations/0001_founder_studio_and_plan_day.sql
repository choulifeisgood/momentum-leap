create type public.app_role as enum ('founder', 'editor');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Read own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create or replace function public.is_studio_editor()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role in ('founder', 'editor'))
$$;
revoke execute on function public.is_studio_editor() from public, anon;
grant execute on function public.is_studio_editor() to authenticated, service_role;

create table public.studio_lessons (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid(),
  title text not null,
  domain text not null default 'business',
  principle text not null default '',
  applies_when text not null default '',
  abstain_when text not null default '',
  action text not null default '',
  why text not null default '',
  ask_or_defer text not null default '',
  ideal_answer text not null default '',
  counterexample text not null default '',
  source text not null default '',
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.studio_lessons to authenticated;
grant all on public.studio_lessons to service_role;
alter table public.studio_lessons enable row level security;
create policy "Editors read lessons" on public.studio_lessons for select to authenticated using ((select public.is_studio_editor()));
create policy "Editors add lessons" on public.studio_lessons for insert to authenticated with check ((select public.is_studio_editor()) and created_by = (select auth.uid()));
create policy "Editors edit lessons" on public.studio_lessons for update to authenticated using ((select public.is_studio_editor())) with check ((select public.is_studio_editor()));
create policy "Editors delete lessons" on public.studio_lessons for delete to authenticated using ((select public.is_studio_editor()));
create trigger studio_lessons_updated_at before update on public.studio_lessons for each row execute function public.update_updated_at_column();

create table public.studio_cases (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null default auth.uid(),
  scenario text not null,
  expected_lesson_id uuid references public.studio_lessons(id) on delete cascade,
  split text not null default 'train' check (split in ('train', 'eval')),
  source text not null default '',
  created_at timestamptz not null default now()
);
create index studio_cases_lesson_idx on public.studio_cases (expected_lesson_id);
grant select, insert, update, delete on public.studio_cases to authenticated;
grant all on public.studio_cases to service_role;
alter table public.studio_cases enable row level security;
create policy "Editors read cases" on public.studio_cases for select to authenticated using ((select public.is_studio_editor()));
create policy "Editors add cases" on public.studio_cases for insert to authenticated with check ((select public.is_studio_editor()) and created_by = (select auth.uid()));
create policy "Editors edit cases" on public.studio_cases for update to authenticated using ((select public.is_studio_editor())) with check ((select public.is_studio_editor()));
create policy "Editors delete cases" on public.studio_cases for delete to authenticated using ((select public.is_studio_editor()));

create table public.studio_releases (
  id uuid primary key default gen_random_uuid(),
  version integer not null unique,
  note text not null default '',
  system_type text not null,
  snapshot jsonb not null,
  metrics jsonb not null default '{}'::jsonb,
  is_active boolean not null default false,
  activated_at timestamptz,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index studio_releases_one_active on public.studio_releases (is_active) where is_active;
grant select, insert, update on public.studio_releases to authenticated;
grant all on public.studio_releases to service_role;
alter table public.studio_releases enable row level security;
create policy "Editors read releases" on public.studio_releases for select to authenticated using ((select public.is_studio_editor()));
create policy "Editors add releases" on public.studio_releases for insert to authenticated with check ((select public.is_studio_editor()) and created_by = (select auth.uid()));
create policy "Editors update releases" on public.studio_releases for update to authenticated using ((select public.is_studio_editor())) with check ((select public.is_studio_editor()));

create table public.studio_release_events (
  id uuid primary key default gen_random_uuid(),
  release_id uuid not null references public.studio_releases(id) on delete cascade,
  action text not null check (action in ('release', 'rollback', 'deactivate')),
  actor uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index studio_release_events_release_idx on public.studio_release_events (release_id);
grant select, insert on public.studio_release_events to authenticated;
grant all on public.studio_release_events to service_role;
alter table public.studio_release_events enable row level security;
create policy "Editors read release events" on public.studio_release_events for select to authenticated using ((select public.is_studio_editor()));
create policy "Editors add release events" on public.studio_release_events for insert to authenticated with check ((select public.is_studio_editor()) and actor = (select auth.uid()));

alter table public.tasks add column if not exists started_at timestamptz;
alter table public.tasks drop constraint tasks_task_type_check;
alter table public.tasks add constraint tasks_task_type_check check (task_type = any (array['deep','shallow','admin','decision','research','waiting','meeting','break']));
alter table public.conversation_messages add column if not exists meta jsonb;