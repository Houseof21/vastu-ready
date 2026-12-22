-- Opt-in workspace activity emails: one row per (user, client) recording the newest
-- event already covered by an email, so nobody is emailed twice for the same activity.
-- Service role only (no RLS policies). Rollback: drop table public.workspace_digest_log;
create table if not exists public.workspace_digest_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  last_event_at timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, client_id)
);
alter table public.workspace_digest_log enable row level security;
