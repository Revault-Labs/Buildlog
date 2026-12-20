-- BUILDLOG PostgreSQL / Supabase Migration 0001
-- Run in Supabase SQL Editor or via `supabase db push`

create extension if not exists "pgcrypto";

-- 1. USERS
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text,
  role text not null default 'owner' check (role in ('owner', 'admin', 'editor', 'viewer')),
  created_at timestamptz not null default now()
);

-- 2. PROJECTS
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users(id) on delete cascade,
  name text not null,
  slug text not null unique,
  description text not null default '',
  logo_url text,
  cover_url text,
  repository_url text,
  repository_full_name text,
  default_branch text not null default 'main',
  visibility text not null default 'private' check (visibility in ('public', 'private', 'archived')),
  development_status text not null default 'AUTO' check (development_status in ('AUTO', 'LIVE', 'BUILDING', 'TESTING', 'DEPLOYING', 'PAUSED', 'IDLE', 'OFFLINE')),
  current_agent text,
  terminal_public boolean not null default false,
  code_diffs_public boolean not null default true,
  heartbeat_timeout_seconds integer not null default 120 check (heartbeat_timeout_seconds >= 15 and heartbeat_timeout_seconds <= 3600),
  watchers_count integer not null default 0,
  last_activity_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_slug on public.projects(slug);
create index if not exists idx_projects_visibility on public.projects(visibility, last_activity_at desc nulls last);
create index if not exists idx_projects_owner on public.projects(owner_id);

-- 3. INTEGRATIONS
create table if not exists public.integrations (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  provider text not null check (provider in ('github', 'github_actions', 'coding_agent', 'terminal_agent', 'manual')),
  encrypted_credentials text,
  configuration jsonb not null default '{}'::jsonb,
  connection_status text not null default 'disconnected' check (connection_status in ('connected', 'disconnected', 'error', 'pending')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, provider)
);

-- 4. PROJECT API KEYS (Hashed per-project ingestion keys for coding agents & terminal capture)
create table if not exists public.project_api_keys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  scopes text[] not null default array['events:write', 'terminal:write'],
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_api_keys_project on public.project_api_keys(project_id);

-- 5. DEVELOPMENT SESSIONS
create table if not exists public.development_sessions (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  agent_name text not null,
  branch text not null default 'main',
  task_description text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'ended')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  last_heartbeat_at timestamptz not null default now()
);

create index if not exists idx_dev_sessions_project_status on public.development_sessions(project_id, status, last_heartbeat_at desc);

-- 6. DEVELOPMENT EVENTS
create table if not exists public.development_events (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source text not null,
  event_type text not null,
  message text not null,
  metadata jsonb not null default '{}'::jsonb,
  external_delivery_id text,
  is_manual boolean not null default false,
  is_public boolean not null default true,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_dev_events_project_occurred on public.development_events(project_id, occurred_at desc);
create unique index if not exists idx_dev_events_dedup on public.development_events(project_id, external_delivery_id) where external_delivery_id is not null;

-- 7. TERMINAL LOGS
create table if not exists public.terminal_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  session_id uuid references public.development_sessions(id) on delete set null,
  output text not null,
  visibility text not null default 'public' check (visibility in ('public', 'private')),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_terminal_logs_project_occurred on public.terminal_logs(project_id, occurred_at desc);

-- 8. CODE CHANGES
create table if not exists public.code_changes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  file_path text not null,
  change_type text not null check (change_type in ('added', 'modified', 'deleted', 'renamed')),
  commit_sha text not null,
  commit_message text,
  author_name text,
  branch text not null default 'main',
  diff_summary text,
  is_public boolean not null default true,
  occurred_at timestamptz not null default now()
);

create index if not exists idx_code_changes_project_occurred on public.code_changes(project_id, occurred_at desc);

-- 9. MILESTONES
create table if not exists public.milestones (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'completed', 'blocked', 'cancelled')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'critical')),
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  related_tasks jsonb not null default '[]'::jsonb,
  start_date date,
  target_date date,
  completed_at timestamptz,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_milestones_project_order on public.milestones(project_id, sort_order asc);

-- 10. DEVELOPMENT LOGS (Daily journal)
create table if not exists public.development_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  author_id uuid references public.users(id) on delete set null,
  author_name text,
  title text not null,
  summary text not null default '',
  content text not null,
  images jsonb not null default '[]'::jsonb,
  related_commits text[] not null default '{}',
  related_milestone_ids uuid[] not null default '{}',
  tags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_dev_logs_project_pub on public.development_logs(project_id, published_at desc nulls last);

-- 11. BUILDS
create table if not exists public.builds (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  provider text not null default 'github_actions',
  external_build_id text not null,
  branch text not null default 'main',
  commit_sha text not null,
  status text not null check (status in ('queued', 'running', 'successful', 'failed', 'cancelled')),
  deployment_environment text,
  test_summary text,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  unique (project_id, provider, external_build_id)
);

create index if not exists idx_builds_project_started on public.builds(project_id, started_at desc);

-- 12. ANNOUNCEMENTS
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  title text not null,
  content text not null,
  status text not null default 'draft' check (status in ('draft', 'published')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);

-- 13. ADMIN AUDIT LOGS
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid references public.projects(id) on delete set null,
  actor_id uuid references public.users(id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created on public.admin_audit_logs(created_at desc);

-- 14. PROJECT WATCHERS (Anonymous/Authenticated watch counters)
create table if not exists public.project_watchers (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  watcher_fingerprint text not null,
  created_at timestamptz not null default now(),
  unique (project_id, watcher_fingerprint)
);

-- ============================================================================
-- TRIGGERS: Auto-update updated_at & Sync auth.users -> public.users
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_dev_logs_updated_at on public.development_logs;
create trigger trg_dev_logs_updated_at
  before update on public.development_logs
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.users (id, email, display_name, role)
  values (
    new.id,
    coalesce(new.email, new.id::text || '@users.local'),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, 'builder'), '@', 1)),
    'owner'
  )
  on conflict (id) do update
  set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

alter table public.users enable row level security;
alter table public.projects enable row level security;
alter table public.integrations enable row level security;
alter table public.project_api_keys enable row level security;
alter table public.development_sessions enable row level security;
alter table public.development_events enable row level security;
alter table public.terminal_logs enable row level security;
alter table public.code_changes enable row level security;
alter table public.milestones enable row level security;
alter table public.development_logs enable row level security;
alter table public.builds enable row level security;
alter table public.announcements enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.project_watchers enable row level security;

-- Helper function: is project public
create or replace function public.is_project_public(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p where p.id = pid and p.visibility = 'public'
  );
$$;

-- Helper function: is current user the project owner
create or replace function public.is_project_owner(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.projects p where p.id = pid and p.owner_id = auth.uid()
  );
$$;

-- users policies
create policy "Users can view own profile" on public.users
  for select using (auth.uid() = id);
create policy "Users can update own profile" on public.users
  for update using (auth.uid() = id);

-- projects policies
create policy "Public projects are readable by everyone" on public.projects
  for select using (visibility = 'public' or owner_id = auth.uid());
create policy "Owners can insert own projects" on public.projects
  for insert with check (auth.uid() = owner_id);
create policy "Owners can update own projects" on public.projects
  for update using (auth.uid() = owner_id);
create policy "Owners can delete own projects" on public.projects
  for delete using (auth.uid() = owner_id);

-- integrations & api keys & audit logs (strictly owner-only)
create policy "Owners manage integrations" on public.integrations
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));
create policy "Owners manage API keys" on public.project_api_keys
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));
create policy "Owners view audit logs" on public.admin_audit_logs
  for select using (actor_id = auth.uid() or (project_id is not null and public.is_project_owner(project_id)));

-- development_sessions policies
create policy "Sessions readable for public projects or owner" on public.development_sessions
  for select using (public.is_project_public(project_id) or public.is_project_owner(project_id));
create policy "Owners manage sessions" on public.development_sessions
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- development_events policies
create policy "Public events readable for public projects" on public.development_events
  for select using ((is_public = true and public.is_project_public(project_id)) or public.is_project_owner(project_id));
create policy "Owners manage events" on public.development_events
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- terminal_logs policies
create policy "Public terminal logs readable only when project terminal_public is enabled" on public.terminal_logs
  for select using (
    public.is_project_owner(project_id)
    or (
      visibility = 'public'
      and exists (
        select 1 from public.projects p
        where p.id = project_id and p.visibility = 'public' and p.terminal_public = true
      )
    )
  );
create policy "Owners manage terminal logs" on public.terminal_logs
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- code_changes policies
create policy "Public code changes readable for public projects" on public.code_changes
  for select using ((is_public = true and public.is_project_public(project_id)) or public.is_project_owner(project_id));
create policy "Owners manage code changes" on public.code_changes
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- milestones policies
create policy "Milestones readable for public projects" on public.milestones
  for select using (public.is_project_public(project_id) or public.is_project_owner(project_id));
create policy "Owners manage milestones" on public.milestones
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- development_logs policies
create policy "Published dev logs readable for public projects" on public.development_logs
  for select using ((status = 'published' and public.is_project_public(project_id)) or public.is_project_owner(project_id));
create policy "Owners manage dev logs" on public.development_logs
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- builds policies
create policy "Builds readable for public projects" on public.builds
  for select using (public.is_project_public(project_id) or public.is_project_owner(project_id));
create policy "Owners manage builds" on public.builds
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- announcements policies
create policy "Published announcements readable for public projects" on public.announcements
  for select using ((status = 'published' and public.is_project_public(project_id)) or public.is_project_owner(project_id));
create policy "Owners manage announcements" on public.announcements
  for all using (public.is_project_owner(project_id)) with check (public.is_project_owner(project_id));

-- Storage bucket for project logos & cover images
insert into storage.buckets (id, name, public)
values ('project-assets', 'project-assets', true)
on conflict (id) do nothing;

create policy "Public read access for project assets" on storage.objects
  for select using (bucket_id = 'project-assets');
create policy "Authenticated users can upload project assets" on storage.objects
  for insert with check (bucket_id = 'project-assets' and auth.role() = 'authenticated');
create policy "Authenticated users can update own project assets" on storage.objects
  for update using (bucket_id = 'project-assets' and auth.role() = 'authenticated');
create policy "Authenticated users can delete own project assets" on storage.objects
  for delete using (bucket_id = 'project-assets' and auth.role() = 'authenticated');
