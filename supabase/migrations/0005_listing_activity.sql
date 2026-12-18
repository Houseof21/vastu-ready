-- Hot Sheet 2.0: authorized listing records, change events, and sync state.
-- Written only by the server sync job (service role). Read only through
-- authenticated server routes (no direct client policies) so licensed MLS data is
-- never exposed publicly. Retention must follow the MLS data license.
-- Rollback: drop table public.listing_events, public.listing_records, public.sync_state;

create table if not exists public.listing_records (
  key text primary key,                 -- `${sourceMls}:${sourceId}`
  source_mls text not null,
  source_id text not null,
  property_id text,
  record jsonb not null,                -- ListingRecord (listedAt w/ precision, first/last observed)
  property jsonb,                       -- normalized catalog Property (for matching)
  listed_at timestamptz,
  listed_precision text not null default 'unknown' check (listed_precision in ('datetime','date','unknown')),
  first_observed_at timestamptz not null,
  last_observed_at timestamptz not null,
  unique (source_mls, source_id)
);
create index if not exists listing_records_listed_idx on public.listing_records (listed_at desc nulls last, key);
create index if not exists listing_records_first_obs_idx on public.listing_records (first_observed_at desc);

create table if not exists public.listing_events (
  id text primary key,                  -- deterministic event id (idempotent ingest)
  listing_key text not null references public.listing_records(key) on delete cascade,
  type text not null check (type in ('new_listing','recently_discovered','price_change','status_change','back_on_market')),
  at timestamptz not null,
  at_source text not null check (at_source in ('source','observed')),
  payload jsonb not null
);
create index if not exists listing_events_at_idx on public.listing_events (at desc, id);
create index if not exists listing_events_listing_idx on public.listing_events (listing_key);

create table if not exists public.sync_state (
  source text primary key,
  last_successful_sync_at timestamptz,
  last_attempt_at timestamptz,
  last_error text,
  last_count integer
);

alter table public.listing_records enable row level security;
alter table public.listing_events enable row level security;
alter table public.sync_state enable row level security;
-- No policies: service role only. Authenticated reads go through server routes.
