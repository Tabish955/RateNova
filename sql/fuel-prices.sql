-- Fuel prices: the whole schema, run once in the Supabase SQL editor.
--
-- Additive by design: nothing here touches a table the currency side uses, and every
-- statement can be run twice without harm. The tables are created empty; the data
-- arrives from the sync engine, never from a migration.
--
-- Why one row per provider per country and fuel, with `is_current`:
--
--   * a price re-read every fifteen minutes and never changing must not become 96
--     history rows a day, so a re-read updates `verified_at` and nothing else;
--   * when a price does change, the old row is kept and marked superseded, which is
--     what the chart reads and what "previous price" means;
--   * `retrieved_at` is when this value was first seen and does not move, because the
--     staleness test reads it; `verified_at` moves on every successful re-read.
--
-- Row level security is on with no policies, so only the service role key can read or
-- write. The browser never talks to this database: it talks to our API.

create table if not exists fuel_prices (
  id bigserial primary key,
  country text not null check (char_length(country) = 2),
  country_name text not null default '',
  fuel text not null,
  grade text not null default '',
  price numeric not null check (price > 0),
  currency text not null check (char_length(currency) between 3 and 4),
  unit text not null,
  price_per_litre numeric,
  definition text not null check (definition in ('regulated', 'national_average', 'market_reported')),
  source text not null,
  source_url text not null default '',
  observed_at timestamptz,
  effective_date date,
  retrieved_at timestamptz not null,
  official boolean not null default false,
  price_usd numeric,
  usd_rate numeric,
  usd_rate_date date,
  usd_rate_at timestamptz,
  verified_at timestamptz not null,
  status text not null default 'single',
  confidence numeric not null default 0,
  is_current boolean not null default true,
  superseded_at timestamptz
);

-- At most one current row per provider and fuel. This is the constraint that makes
-- "insert only what changed" safe even if two sweeps ever raced.
create unique index if not exists fuel_prices_one_current
  on fuel_prices (country, fuel, source) where is_current;

create index if not exists fuel_prices_current_country
  on fuel_prices (country, fuel) where is_current;
create index if not exists fuel_prices_history
  on fuel_prices (country, fuel, effective_date desc nulls last);
create index if not exists fuel_prices_source_current
  on fuel_prices (source) where is_current;

comment on column fuel_prices.retrieved_at is 'When this value was first seen; does not move on re-read.';
comment on column fuel_prices.verified_at is 'When this value was last confirmed by the provider.';
comment on column fuel_prices.superseded_at is 'When a later row replaced this one.';

create table if not exists fuel_source_runs (
  id bigserial primary key,
  source text not null,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  ok boolean not null,
  records integer not null default 0,
  countries integer not null default 0,
  ms integer not null default 0,
  error text
);

create index if not exists fuel_source_runs_recent on fuel_source_runs (started_at desc);
create index if not exists fuel_source_runs_source on fuel_source_runs (source, started_at desc);

-- The sweep lock. One row per named lock; `expires_at` is what stops a function that
-- died mid-sweep from wedging the system until somebody notices.
create table if not exists fuel_sync_locks (
  key text primary key,
  holder text not null,
  acquired_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists fuel_meta (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);

alter table fuel_prices enable row level security;
alter table fuel_source_runs enable row level security;
alter table fuel_sync_locks enable row level security;
alter table fuel_meta enable row level security;

-- Belt and brace. RLS with no policies already refuses everyone but the service
-- role, but a public key with no table privileges cannot even ask: `/rest/v1/...`
-- answers 401 instead of an empty 200 that looks like a working API.
revoke all on table fuel_prices, fuel_source_runs, fuel_sync_locks, fuel_meta from anon, authenticated;

-- A year of tidying in one statement, for when the history table has grown: keep the
-- newest 400 superseded rows per country, fuel and source. Run it by hand.
-- delete from fuel_prices f using (
--   select id, row_number() over (partition by country, fuel, source order by retrieved_at desc) as rn
--   from fuel_prices where is_current = false
-- ) ranked where f.id = ranked.id and ranked.rn > 400;
