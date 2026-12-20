-- BUILDLOG Migration 0002: Diff line metrics, session cwd, and sample marker

alter table public.code_changes
  add column if not exists additions integer not null default 0,
  add column if not exists deletions integer not null default 0;

alter table public.development_sessions
  add column if not exists cwd text;

alter table public.projects
  add column if not exists is_sample boolean not null default false;
