-- WebLens platform schema. All client access goes through Edge Functions.
-- RLS is enabled with no anon/authenticated policies (default deny).

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'user' check (role in ('user', 'owner')),
  status text not null default 'active' check (status in ('active', 'blocked')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);

create table if not exists public.websites (
  id uuid primary key default gen_random_uuid(),
  domain text not null unique,
  first_analyzed_at timestamptz not null default now(),
  last_analyzed_at timestamptz not null default now(),
  analysis_count integer not null default 0,
  last_score integer
);

create table if not exists public.analyses (
  id text primary key,
  website_id uuid references public.websites (id) on delete set null,
  url text not null,
  domain text not null,
  page_urls text[] not null default '{}',
  started_at timestamptz not null,
  finished_at timestamptz not null,
  duration_ms integer not null default 0,
  user_id uuid references auth.users (id) on delete set null,
  guest_id text,
  status text not null check (status in ('success', 'failed')),
  overall_score integer,
  technical_score integer,
  content_score integer,
  geo_score integer,
  metadata_score integer,
  issue_count integer not null default 0,
  severity_counts jsonb not null default '{}'::jsonb,
  engine_summary jsonb not null default '{}'::jsonb,
  error_code text,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists analyses_domain_created_idx on public.analyses (domain, created_at desc);
create index if not exists analyses_created_idx on public.analyses (created_at desc);
create index if not exists analyses_status_idx on public.analyses (status);
create index if not exists analyses_guest_idx on public.analyses (guest_id);

create table if not exists public.analysis_issues (
  id uuid primary key default gen_random_uuid(),
  analysis_id text not null references public.analyses (id) on delete cascade,
  check_id text not null,
  title text not null,
  category text not null,
  severity text not null,
  status text not null,
  description text not null,
  recommendation text not null,
  evidence jsonb not null default '[]'::jsonb,
  priority integer not null default 0
);

create index if not exists analysis_issues_analysis_idx on public.analysis_issues (analysis_id);
create index if not exists analysis_issues_check_idx on public.analysis_issues (check_id);

create table if not exists public.ai_solutions (
  id uuid primary key default gen_random_uuid(),
  analysis_id text not null references public.analyses (id) on delete cascade,
  check_id text not null,
  input_hash text not null,
  status text not null check (status in ('completed', 'failed', 'quota')),
  result jsonb,
  provider text,
  model text,
  prompt_tokens integer,
  completion_tokens integer,
  error_message text,
  created_at timestamptz not null default now(),
  unique (analysis_id, check_id, input_hash)
);

create index if not exists ai_solutions_analysis_idx on public.ai_solutions (analysis_id, check_id, created_at desc);

create table if not exists public.ai_requests (
  id uuid primary key default gen_random_uuid(),
  analysis_id text references public.analyses (id) on delete set null,
  check_id text,
  guest_id text,
  user_id uuid,
  provider text not null,
  model text not null,
  capability text not null,
  status text not null,
  http_status integer,
  prompt_tokens integer,
  completion_tokens integer,
  latency_ms integer,
  error_message text,
  created_at timestamptz not null default now()
);

create index if not exists ai_requests_created_idx on public.ai_requests (created_at desc);

create table if not exists public.ai_provider_status (
  provider text primary key check (provider in ('groq', 'gemini', 'openrouter')),
  enabled boolean not null default true,
  priority integer not null,
  text_model text not null,
  vision_model text not null,
  exhausted_until timestamptz,
  last_error text,
  requests_ok integer not null default 0,
  requests_fail integer not null default 0,
  tokens_used integer not null default 0,
  failovers integer not null default 0,
  cycle_date text,
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_limits (
  subject text primary key,
  day text not null,
  day_count integer not null default 0,
  minute_window timestamptz not null default now(),
  minute_count integer not null default 0
);

create table if not exists public.admin_settings (
  id integer primary key default 1 check (id = 1),
  solutions_enabled boolean not null default true,
  daily_limit integer not null default 20,
  per_minute_limit integer not null default 4,
  max_output_tokens integer not null default 1200,
  timeout_ms integer not null default 25000,
  cycle_timezone text not null default 'Asia/Tehran',
  retention_days integer not null default 180,
  updated_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null,
  target text,
  detail text,
  created_at timestamptz not null default now()
);

create table if not exists public.error_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  analysis_id text,
  message text not null,
  created_at timestamptz not null default now()
);

create index if not exists error_logs_created_idx on public.error_logs (created_at desc);

insert into public.admin_settings (id) values (1) on conflict (id) do nothing;

insert into public.ai_provider_status (provider, priority, text_model, vision_model) values
  ('groq', 1, 'openai/gpt-oss-120b', 'qwen/qwen3.8-27b'),
  ('gemini', 2, 'gemini-3.5-flash-lite', 'gemini-3.5-flash-lite'),
  ('openrouter', 3, 'openrouter/free', 'google/gemma-4-26b-a4b-it:free')
on conflict (provider) do nothing;

alter table public.profiles enable row level security;
alter table public.websites enable row level security;
alter table public.analyses enable row level security;
alter table public.analysis_issues enable row level security;
alter table public.ai_solutions enable row level security;
alter table public.ai_requests enable row level security;
alter table public.ai_provider_status enable row level security;
alter table public.usage_limits enable row level security;
alter table public.admin_settings enable row level security;
alter table public.audit_logs enable row level security;
alter table public.error_logs enable row level security;

-- No policies: anon and authenticated roles cannot read or write these tables directly.
-- Edge Functions use the service role, which bypasses RLS, after their own authorization checks.
