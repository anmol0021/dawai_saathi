-- Dawai Saathi schema (Supabase Postgres). Idempotent: safe to run more than once.
-- All access goes through Next.js API routes with the server-only service key.
-- RLS is enabled with NO policies → the public anon key can read/write nothing.

create extension if not exists pgcrypto;

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,                       -- 6 digits
  is_demo boolean not null default false,
  virtual_now timestamptz,                         -- demo clock; null = real time
  fast_mode boolean not null default false,        -- demo: missed window = 1 min
  created_at timestamptz not null default now()
);

create table if not exists members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  role text not null check (role in ('parent','caregiver')),
  display_name text not null,                      -- first name only
  language text not null default 'hi',             -- hi | en (| ta | bn | mr stretch)
  whatsapp_number text unique,                     -- E.164, optional; team demo phones only
  last_inbound_at timestamptz,                     -- last WhatsApp message from member (24 h window)
  slot_times jsonb not null default '{"morning":"08:00","afternoon":"14:00","evening":"18:00","night":"21:00"}',
  created_at timestamptz not null default now()
);
create index if not exists members_family_idx on members(family_id);

-- One row per logged-in device (several judges can share the demo member).
create table if not exists devices (
  token_hash text primary key,                     -- sha256 of the random token kept in localStorage
  member_id uuid not null references members(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references members(id) on delete cascade,
  endpoint text unique not null,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists prescriptions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  image_path text not null,
  ai_output jsonb,
  status text not null default 'draft' check (status in ('draft','confirmed','discarded')),
  created_at timestamptz not null default now()
);

create table if not exists medicines (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  prescription_id uuid references prescriptions(id) on delete set null,
  name_as_written text,
  display_name text not null,
  generic_name text,
  strength text,
  form text not null default 'tablet' check (form in ('tablet','capsule','syrup','drops','inhaler','injection','cream','other')),
  quantity_per_dose text,
  slots text[] not null default '{}',
  food_relation text not null default 'any' check (food_relation in ('before','after','with','any')),
  as_needed boolean not null default false,
  start_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  end_date date,
  source text not null check (source in ('prescription_ai','manual')),
  ai_confidence numeric,
  confirmed_by_caregiver boolean not null default false,
  bbox jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists medicines_family_idx on medicines(family_id);

create table if not exists stock_items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  medicine_id uuid references medicines(id) on delete set null,
  image_paths text[] not null default '{}',
  thumb_path text,
  name_read text,
  batch text,
  mfg_date date,
  expiry_date date,                                -- normalised; end of month for MM/YYYY
  expiry_raw_text text,
  expiry_source text,
  expiry_confidence numeric,
  expiry_bbox jsonb,
  confirmed_by_caregiver boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists stock_family_idx on stock_items(family_id);
-- where the expiry date came from (null = unknown, e.g. a cut strip)
alter table stock_items drop constraint if exists stock_items_expiry_source_check;
alter table stock_items add constraint stock_items_expiry_source_check
  check (expiry_source in ('photo_ai','manual_picker','manual_typed','manual_voice','qr','bill','batch_match'));

create table if not exists dose_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  medicine_id uuid not null references medicines(id) on delete cascade,
  slot text not null,
  scheduled_at timestamptz not null,
  snooze_until timestamptz,
  status text not null default 'pending' check (status in ('pending','taken','missed','not_taken','snoozed')),
  notified_at timestamptz,
  wa_notified_at timestamptz,
  caregiver_alerted_at timestamptz,
  responded_at timestamptz,
  response_source text check (response_source in ('button','voice','caregiver','whatsapp_button','whatsapp_voice','whatsapp_text')),
  unique (medicine_id, scheduled_at)
);
create index if not exists dose_status_idx on dose_events (status, scheduled_at);
create index if not exists dose_family_idx on dose_events (family_id, scheduled_at);

create table if not exists alerts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  kind text not null,                              -- missed_dose | expiry_soon | expired | no_valid_strip | course_ended
  dedupe_key text not null,                        -- e.g. 'expired:<stock_id>' so an alert fires once
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  unique (family_id, dedupe_key)
);

create table if not exists wa_messages (
  id bigserial primary key,
  member_id uuid references members(id) on delete set null,
  direction text check (direction in ('in','out')),
  wa_message_id text unique,
  type text,
  dose_event_id uuid references dose_events(id) on delete set null,
  payload jsonb,
  status text,
  created_at timestamptz not null default now()
);

create table if not exists ai_logs (
  id bigserial primary key,
  family_id uuid references families(id) on delete set null,
  kind text,                                       -- prescription | strip | voice_intent | date_normalise
  model text,
  latency_ms int,
  ok boolean,
  confidence numeric,
  error text,
  created_at timestamptz not null default now()
);
create index if not exists ai_logs_family_idx on ai_logs(family_id, created_at);

alter table families enable row level security;
alter table members enable row level security;
alter table devices enable row level security;
alter table push_subscriptions enable row level security;
alter table prescriptions enable row level security;
alter table medicines enable row level security;
alter table stock_items enable row level security;
alter table dose_events enable row level security;
alter table alerts enable row level security;
alter table wa_messages enable row level security;
alter table ai_logs enable row level security;

-- Newer Supabase projects don't auto-grant API roles on tables created via SQL.
-- Grant ONLY the server's service_role; anon/authenticated (browser keys) get nothing.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
revoke all on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Real Indian medicine brand names (≈180k), built from the MIT-licensed
-- "Indian Medicine Dataset" (github.com/junioralive/Indian-Medicine-Dataset)
-- by scripts/build-brands.py and loaded by scripts/load-brands.ts.
-- Used to check whether a name the AI read actually exists, and to retrieve
-- real, similarly-spelled candidates (trigram fuzzy search) when it doesn't.
create extension if not exists pg_trgm with schema extensions;

create table if not exists med_brands (
  key text primary key,          -- lowercased letters+digits, e.g. 'telvash'
  display text not null,         -- 'Telvas H'
  composition text,              -- 'Telmisartan + Hydrochlorothiazide'
  active boolean not null default true
);
create index if not exists med_brands_trgm on med_brands using gin (key extensions.gin_trgm_ops);
alter table med_brands enable row level security;

create or replace function match_brands(q text, lim int default 5)
returns table (key text, display text, composition text, active boolean, sim real)
language sql stable
set search_path = public, extensions
as $$
  select b.key, b.display, b.composition, b.active, similarity(b.key, q) as sim
  from med_brands b
  where b.key % q
  order by sim desc, b.active desc, length(b.key)
  limit lim
$$;

grant all on med_brands to service_role;
grant execute on function match_brands(text, int) to service_role;
revoke all on med_brands from anon, authenticated;
revoke execute on function match_brands(text, int) from anon, authenticated, public;
