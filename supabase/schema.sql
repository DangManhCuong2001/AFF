-- Vipee Studio Operations & Cost Telemetry Schema (PostgreSQL / Supabase)
-- Run this once in Supabase SQL Editor to enable persistent cloud storage for /dashboard.

create extension if not exists pgcrypto;

-- 1. Products catalog (normalized parent table)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  shop_product_id text unique,
  name text not null,
  category text not null default 'home',
  price_vnd numeric,
  product_url text,
  thumbnail_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Video production projects (tracks each end-to-end studio run)
create table if not exists public.video_projects (
  id text primary key,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  category text not null default 'home',
  price_vnd numeric,
  product_url text,
  thumbnail_url text,
  status text not null check (
    status in ('analyzed', 'voiced', 'ai_video_ready', 'rendered', 'published', 'failed')
  ),
  voice_provider text not null default 'vibi-capcut',
  visual_mode text not null default 'vids-experiment',
  duration_sec numeric not null default 0,
  scene_count integer not null default 0,
  caption text,
  hashtags jsonb not null default '[]'::jsonb,
  storyboard_scenes jsonb not null default '[]'::jsonb,
  tiktok_publish_id text,
  tiktok_mode text,
  video_url text,
  estimated_cost_vnd numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.video_projects add column if not exists video_url text;

create index if not exists idx_video_projects_updated_at
  on public.video_projects (updated_at desc);

create index if not exists idx_video_projects_status
  on public.video_projects (status);

-- 3. API telemetry & service cost logs
create table if not exists public.api_usage_logs (
  id uuid primary key default gen_random_uuid(),
  project_id text references public.video_projects(id) on delete cascade,
  service text not null check (
    service in (
      'tiktok-import',
      'gemini-analyze',
      'cloudflare-context',
      'vibi-capcut',
      'vibi-elevenlabs',
      'elevenlabs',
      'google-tts',
      'google-vids',
      'remotion-render',
      'tiktok-publish'
    )
  ),
  status text not null check (status in ('success', 'error')),
  duration_ms integer not null default 0,
  estimated_cost_vnd numeric not null default 0,
  error_message text,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_api_usage_logs_created_at
  on public.api_usage_logs (created_at desc);

create index if not exists idx_api_usage_logs_service
  on public.api_usage_logs (service, status);

-- 4. Analytical SQL views for management reporting
create or replace view public.v_service_cost_breakdown as
select
  service,
  count(*)::int as total_calls,
  count(*) filter (where status = 'success')::int as success_calls,
  count(*) filter (where status = 'error')::int as error_calls,
  round(avg(duration_ms))::int as avg_duration_ms,
  coalesce(sum(estimated_cost_vnd), 0)::numeric as total_cost_vnd
from public.api_usage_logs
group by service
order by total_calls desc;

create or replace view public.v_daily_operations as
select
  date_trunc('day', created_at) as day,
  count(*)::int as total_projects,
  count(*) filter (where status in ('rendered', 'published'))::int as completed_projects,
  coalesce(sum(estimated_cost_vnd), 0)::numeric as total_cost_vnd
from public.video_projects
group by 1
order by 1 desc;

