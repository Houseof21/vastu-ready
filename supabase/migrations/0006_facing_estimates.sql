-- Automated facing estimates (GIS). Service-role only. Estimates are evidence,
-- never confirmation; a person confirms in the Orientation Studio.
-- Rollback: drop table public.facing_estimates;
create table if not exists public.facing_estimates (
  listing_key text primary key references public.listing_records(key) on delete cascade,
  evidence jsonb not null,               -- Evidence<Cardinal8> (estimated | unknown)
  candidates text[] not null default '{}',
  ambiguous boolean not null default false,
  reasons text[] not null default '{}',
  coverage text,
  attempted_at timestamptz not null default now(),
  status text not null default 'done' check (status in ('done','failed'))
);
create index if not exists facing_estimates_attempted_idx on public.facing_estimates (attempted_at);
alter table public.facing_estimates enable row level security;
