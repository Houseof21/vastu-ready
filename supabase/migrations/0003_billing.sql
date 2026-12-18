-- Subscriptions (Stripe). One row per user, written ONLY by the Stripe webhook
-- via the service role. Users may read their own row; they can never write it,
-- so plan/status can't be self-granted from the browser.

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  plan text not null default 'free' check (plan in ('free', 'pro', 'team')),
  status text not null default 'inactive',
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.subscriptions enable row level security;

drop policy if exists "read own subscription" on public.subscriptions;
create policy "read own subscription" on public.subscriptions
  for select using (auth.uid() = user_id);
-- No insert/update/delete policies: only the service role (webhook) writes.

create index if not exists subscriptions_customer_idx on public.subscriptions (stripe_customer_id);
