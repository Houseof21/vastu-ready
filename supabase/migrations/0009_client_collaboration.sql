-- Shared client collaboration: homes shared with a client, comments, per-person
-- reactions (with optional pass reasons), tour requests, and agent-only tasks.
-- Visibility follows can_see_client(); agent-only data follows is_client_agent().
-- Rollback: drop table public.client_tasks, public.client_tours, public.client_reactions,
--   public.client_comments, public.client_homes; drop function public.my_client_role;

create table if not exists public.client_homes (
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null check (length(property_id) <= 200),
  added_by uuid references auth.users(id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (client_id, property_id)
);

create table if not exists public.client_comments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists client_comments_idx on public.client_comments (client_id, property_id, created_at);

create table if not exists public.client_reactions (
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('love','like','pass')),
  pass_reasons text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (client_id, property_id, user_id)
);

create table if not exists public.client_tours (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null,
  requested_by uuid not null references auth.users(id) on delete cascade,
  proposed_for timestamptz,
  status text not null default 'requested' check (status in ('requested','confirmed','completed','cancelled')),
  note text check (length(note) <= 500),
  created_at timestamptz not null default now()
);

create table if not exists public.client_tasks (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  title text not null check (length(title) between 1 and 300),
  done boolean not null default false,
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.client_homes enable row level security;
alter table public.client_comments enable row level security;
alter table public.client_reactions enable row level security;
alter table public.client_tours enable row level security;
alter table public.client_tasks enable row level security;

create policy "homes: attached read" on public.client_homes for select using (public.can_see_client(client_id));
create policy "homes: attached add" on public.client_homes for insert with check (public.can_see_client(client_id) and added_by = auth.uid());
create policy "homes: agent side remove" on public.client_homes for delete using (public.is_client_agent(client_id));

create policy "comments: attached read" on public.client_comments for select using (public.can_see_client(client_id));
create policy "comments: attached write own" on public.client_comments for insert with check (public.can_see_client(client_id) and author_id = auth.uid());

create policy "reactions: attached read" on public.client_reactions for select using (public.can_see_client(client_id));
create policy "reactions: own upsert" on public.client_reactions for insert with check (public.can_see_client(client_id) and user_id = auth.uid());
create policy "reactions: own update" on public.client_reactions for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_see_client(client_id));

-- Anyone attached may REQUEST a tour; only the agent side may change its status.
create policy "tours: attached read" on public.client_tours for select using (public.can_see_client(client_id));
create policy "tours: attached request" on public.client_tours for insert
  with check (public.can_see_client(client_id) and requested_by = auth.uid() and status = 'requested');
create policy "tours: agent side update" on public.client_tours for update using (public.is_client_agent(client_id)) with check (public.is_client_agent(client_id));

create policy "tasks: agent side only" on public.client_tasks for all using (public.is_client_agent(client_id)) with check (public.is_client_agent(client_id));

-- Which side of a client the caller is on (for UI only; RLS is the enforcement).
create or replace function public.my_client_role(cid uuid) returns text
  language sql stable security definer set search_path = public as $$
  select case
    when public.is_client_agent(cid) then 'agent'
    when exists (select 1 from public.client_members m where m.client_id = cid and m.user_id = auth.uid()) then 'member'
    else null end
$$;
revoke all on function public.my_client_role(uuid) from public;
grant execute on function public.my_client_role(uuid) to authenticated;
