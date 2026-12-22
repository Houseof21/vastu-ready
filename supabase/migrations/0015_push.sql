-- Push notifications for the website (Web Push) and the store apps (FCM tokens).
-- Each user manages only their own devices. Sending happens server-side with the
-- service role; push_log makes each activity event notify at most once.
-- Rollback: drop table public.push_log, public.push_subscriptions;
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('web','fcm')),
  endpoint text unique check (endpoint is null or (endpoint ~ '^https://' and length(endpoint) <= 2000)),
  p256dh text check (length(p256dh) <= 200),
  auth text check (length(auth) <= 100),
  token text unique check (length(token) <= 4096),
  platform text check (platform in ('web','ios','android')),
  created_at timestamptz not null default now(),
  check ((kind = 'web' and endpoint is not null and p256dh is not null and auth is not null) or (kind = 'fcm' and token is not null))
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy "push: own read" on public.push_subscriptions for select using (user_id = auth.uid());
create policy "push: own add" on public.push_subscriptions for insert with check (user_id = auth.uid());
create policy "push: own remove" on public.push_subscriptions for delete using (user_id = auth.uid());

create table if not exists public.push_log (
  client_id uuid not null references public.clients(id) on delete cascade,
  event_id text not null,
  sent_at timestamptz not null default now(),
  primary key (client_id, event_id)
);
alter table public.push_log enable row level security;
-- No policies: service role only.
