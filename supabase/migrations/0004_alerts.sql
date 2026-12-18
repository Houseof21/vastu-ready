-- Saved-search alert bookkeeping. Written only by the alert job (service role).
-- alert_deliveries makes alerts idempotent: a home is emailed for a search once.

create table if not exists public.alert_deliveries (
  user_id uuid not null references auth.users on delete cascade,
  search_id text not null,
  property_id text not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, search_id, property_id)
);

create table if not exists public.alert_runs (
  user_id uuid not null references auth.users on delete cascade,
  search_id text not null,
  last_sent_at timestamptz not null default now(),
  primary key (user_id, search_id)
);

alter table public.alert_deliveries enable row level security;
alter table public.alert_runs enable row level security;

drop policy if exists "read own deliveries" on public.alert_deliveries;
create policy "read own deliveries" on public.alert_deliveries for select using (auth.uid() = user_id);
drop policy if exists "read own runs" on public.alert_runs;
create policy "read own runs" on public.alert_runs for select using (auth.uid() = user_id);
