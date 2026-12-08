-- Spike table; the real schema replaces this in 0002.
create table spike_pings (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now()
);
