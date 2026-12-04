create table lists (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,              -- short, unguessable (10 chars)
  title text not null,
  owner_name text not null,
  owner_key_hash text not null,           -- sha256 of owner key; never store raw
  unwrap_at timestamptz not null,
  unwrapped_at timestamptz,               -- set by "Unwrap now" or first view after unwrap_at
  theme text not null default 'classic',
  created_at timestamptz not null default now()
);
create table items (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references lists(id) on delete cascade,
  url text, title text not null, image_url text, price_text text, note text,
  position int not null default 0,
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create table claims (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null unique references items(id) on delete cascade,  -- one claim per item
  list_id uuid not null references lists(id) on delete cascade,
  giver_name text not null,
  giver_token_hash text not null,
  message text,
  created_at timestamptz not null default now()
);
create index on items(list_id);
create index on claims(list_id);
