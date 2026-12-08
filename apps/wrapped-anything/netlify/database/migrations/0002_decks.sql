drop table if exists spike_pings;

create table decks (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text,
  domain text not null,
  source text not null,
  year int not null,
  stats jsonb not null,
  story jsonb not null,
  stats_hash text not null,
  delete_key_hash text not null,
  views int not null default 0,
  created_at timestamptz not null default now()
);

create table comparisons (
  a_slug text not null,
  b_slug text not null,
  verdict jsonb not null,
  created_at timestamptz not null default now(),
  primary key (a_slug, b_slug)
);

create table ai_cache (
  hash text primary key,
  kind text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

create table ai_calls (
  id bigint generated always as identity primary key,
  kind text not null,
  ok boolean not null,
  ms int not null,
  created_at timestamptz not null default now()
);
create index ai_calls_created_at_idx on ai_calls (created_at);
