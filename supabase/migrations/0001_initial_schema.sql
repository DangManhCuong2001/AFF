-- ============================================================================
-- AutoMKT — Multi-tenant Marketing & Sales Automation Schema (Supabase / Postgres)
-- Extensible core: supports Facebook first, ready for Threads, TikTok, Shopee, Zalo
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. Workspaces (Multi-tenant ready for SaaS expansion)
create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid,
  name text not null default 'Default Workspace',
  ai_provider text not null default 'auto', -- 'auto' | 'gemini' | 'openai' | 'mock'
  telegram_chat_id text,
  created_at timestamptz not null default now()
);

-- 2. Products (Single Source of Truth for Content AI & Sales Chatbot)
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  category text not null default 'Chưa phân loại',
  source text not null default 'manual',         -- 'tiktokshop' | 'shopee' | 'facebook' | 'website' | 'manual'
  price integer not null default 0,
  compare_at_price integer,
  description text not null default '',
  usp jsonb not null default '[]'::jsonb,        -- string[]
  faq jsonb not null default '[]'::jsonb,        -- { q: string, a: string }[]
  shipping_policy text not null default '',
  product_url text,
  images jsonb not null default '[]'::jsonb,     -- string[]
  affiliate_url text,
  stock_qty integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Channel Connections (Extensible platform registry)
create table if not exists public.channel_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null,                        -- 'facebook' | 'threads' | 'tiktok' | 'shopee'
  mode text not null default 'sandbox',          -- 'sandbox' | 'live'
  account_name text not null,
  credentials jsonb not null default '{}'::jsonb,-- { pageId, accessToken, adAccountId, verifyToken }
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(workspace_id, platform)
);

-- 4. Content Items (AI-generated posts & scheduler)
create table if not exists public.content_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  platform text not null default 'facebook',
  format text not null default 'fb_sales_post',  -- 'fb_sales_post' | 'fb_storytelling' | ...
  media_type text not null default 'text',       -- 'text' | 'video'
  video_url text,
  thumbnail_url text,
  duration_sec integer,
  published_platforms jsonb not null default '[]'::jsonb,
  title text not null,
  body text not null,
  hashtags jsonb not null default '[]'::jsonb,
  cta text not null default '',
  status text not null default 'draft',          -- 'draft' | 'approved' | 'scheduled' | 'published' | 'failed'
  scheduled_at timestamptz,
  published_at timestamptz,
  external_post_id text,
  publish_log text,
  created_at timestamptz not null default now()
);

-- 5. Conversations (Messenger / Comment / Simulator sessions)
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null default 'facebook',
  external_user_id text not null,
  customer_name text not null default 'Khách hàng',
  ai_enabled boolean not null default true,      -- false = Human Takeover
  status text not null default 'open',           -- 'open' | 'ordered' | 'closed'
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- 6. Messages
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender text not null,                          -- 'customer' | 'ai' | 'human'
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 7. Orders (Draft & confirmed orders extracted by AI Chatbot)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  platform text not null default 'facebook',
  customer_name text not null,
  phone text not null,
  address text not null,
  items jsonb not null default '[]'::jsonb,      -- { productId, productName, qty, unitPrice }[]
  total_amount integer not null default 0,
  status text not null default 'draft',          -- 'draft' | 'confirmed' | 'cancelled'
  note text,
  created_at timestamptz not null default now()
);

-- 8. Ad Campaigns (Synced from Meta Ads or simulated in Sandbox)
create table if not exists public.ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null default 'facebook',
  external_campaign_id text,
  name text not null,
  status text not null default 'active',         -- 'active' | 'paused'
  daily_budget integer not null default 300000,
  spend integer not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  leads integer not null default 0,
  updated_at timestamptz not null default now()
);

-- 9. Ad Automation Rules
create table if not exists public.ad_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  platform text not null default 'facebook',
  name text not null,
  metric text not null,                          -- 'spend' | 'cpl' | 'ctr'
  operator text not null,                        -- '>' | '<' | '>=' | '<='
  threshold numeric not null,
  require_zero_leads boolean not null default false,
  action text not null,                          -- 'pause_campaign' | 'increase_budget_20' | 'alert_only'
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 10. Ad Rule Execution Logs
create table if not exists public.ad_rule_logs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  rule_id uuid references public.ad_rules(id) on delete set null,
  campaign_id uuid references public.ad_campaigns(id) on delete set null,
  rule_name text not null,
  campaign_name text not null,
  action_taken text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- Indexes for common queries
create index if not exists idx_products_workspace on public.products(workspace_id);
create index if not exists idx_content_workspace_status on public.content_items(workspace_id, status);
create index if not exists idx_conversations_workspace on public.conversations(workspace_id, updated_at desc);
create index if not exists idx_messages_conversation on public.messages(conversation_id, created_at asc);
create index if not exists idx_orders_workspace on public.orders(workspace_id, created_at desc);
create index if not exists idx_ad_campaigns_workspace on public.ad_campaigns(workspace_id);

-- Default Workspace seed (idempotent)
insert into public.workspaces (id, name, ai_provider)
values ('00000000-0000-0000-0000-000000000001', 'Workspace Mặc Định', 'auto')
on conflict (id) do nothing;
