-- Phase 3 foundation: organizations/seats, clients with assignment, household
-- members, versioned client profiles, private agent notes, invites, agent public
-- pages and consented leads. Every table has RLS. Server-only writes (invites,
-- leads) have no client policies and go through the service role.
-- Rollback: drop table public.leads, public.agent_pages, public.invites,
--   public.agent_notes, public.client_profiles, public.client_members,
--   public.clients, public.memberships, public.organizations cascade;
--   drop function public.is_org_member, public.org_role, public.can_see_client,
--   public.is_client_agent, public.enforce_seat_limit;

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  seat_limit integer not null default 1 check (seat_limit between 1 and 500),
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','agent')),
  status text not null default 'active' check (status in ('active','invited','removed')),
  created_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships (user_id) where status = 'active';

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  assigned_agent_id uuid references auth.users(id) on delete set null,
  display_name text not null check (length(display_name) between 1 and 120),
  stage text not null default 'lead' check (stage in ('lead','active','shortlist','touring','offer','under_contract','closed','archived')),
  lead_source text,
  contact_consent boolean not null default false,
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists clients_org_idx on public.clients (org_id);
create index if not exists clients_agent_idx on public.clients (assigned_agent_id);

create table if not exists public.client_members (
  client_id uuid not null references public.clients(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'buyer' check (role in ('buyer','household')),
  primary key (client_id, user_id)
);

create table if not exists public.client_profiles (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  version integer not null,
  criteria jsonb not null,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (client_id, version)
);

create table if not exists public.agent_notes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (length(body) <= 5000),
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  token_hash text primary key,                 -- sha-256 of the token; raw token never stored
  org_id uuid references public.organizations(id) on delete cascade,
  client_id uuid references public.clients(id) on delete cascade,
  role text not null check (role in ('admin','agent','buyer','household')),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  used_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  check (org_id is not null or client_id is not null)
);

create table if not exists public.agent_pages (
  slug text primary key check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  display_name text not null check (length(display_name) between 1 and 80),
  brokerage text check (length(brokerage) <= 120),
  bio text check (length(bio) <= 1000),
  show_vastu boolean not null default true,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  agent_user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (length(name) between 1 and 120),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  phone text check (length(phone) <= 40),
  message text check (length(message) <= 2000),
  criteria jsonb,
  consent_contact boolean not null check (consent_contact = true),
  consent_text text not null,
  source text not null default 'agent_page',
  ip_hash text,
  created_at timestamptz not null default now()
);
create index if not exists leads_agent_idx on public.leads (agent_user_id, created_at desc);

-- ---- Helper functions (security definer, fixed search_path) -------------------
create or replace function public.is_org_member(org uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.org_id = org and m.user_id = auth.uid() and m.status = 'active')
$$;

create or replace function public.org_role(org uuid) returns text
  language sql stable security definer set search_path = public as $$
  select m.role from public.memberships m where m.org_id = org and m.user_id = auth.uid() and m.status = 'active'
$$;

-- Agent side: the assigned agent, or an owner/admin of the client's organization.
create or replace function public.is_client_agent(cid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.clients c
    where c.id = cid and (
      c.assigned_agent_id = auth.uid()
      or public.org_role(c.org_id) in ('owner','admin')
    )
  )
$$;

-- Anyone legitimately attached to the client: agent side or a client member.
create or replace function public.can_see_client(cid uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select public.is_client_agent(cid)
      or exists (select 1 from public.client_members cm where cm.client_id = cid and cm.user_id = auth.uid())
$$;

-- Seat limit: active members can't exceed the organization's seat_limit.
create or replace function public.enforce_seat_limit() returns trigger
  language plpgsql security definer set search_path = public as $$
declare used integer; lim integer;
begin
  if new.status <> 'active' then return new; end if;
  select seat_limit into lim from public.organizations where id = new.org_id for update;
  select count(*) into used from public.memberships
    where org_id = new.org_id and status = 'active' and user_id <> new.user_id;
  if used + 1 > lim then
    raise exception 'Seat limit reached (% of %)', used, lim using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists memberships_seat_limit on public.memberships;
create trigger memberships_seat_limit before insert or update on public.memberships
  for each row execute function public.enforce_seat_limit();

-- ---- RLS -------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.clients enable row level security;
alter table public.client_members enable row level security;
alter table public.client_profiles enable row level security;
alter table public.agent_notes enable row level security;
alter table public.invites enable row level security;
alter table public.agent_pages enable row level security;
alter table public.leads enable row level security;

create policy "org: members read" on public.organizations for select using (public.is_org_member(id));
create policy "org: owner/admin update" on public.organizations for update using (public.org_role(id) in ('owner','admin'));

create policy "memberships: same org read" on public.memberships for select using (public.is_org_member(org_id));
create policy "memberships: owner/admin manage" on public.memberships for all
  using (public.org_role(org_id) in ('owner','admin')) with check (public.org_role(org_id) in ('owner','admin'));

create policy "clients: attached read" on public.clients for select using (public.can_see_client(id));
create policy "clients: org agents create" on public.clients for insert
  with check (public.is_org_member(org_id) and (assigned_agent_id = auth.uid() or public.org_role(org_id) in ('owner','admin')));
create policy "clients: agent side update" on public.clients for update using (public.is_client_agent(id)) with check (public.is_client_agent(id));

create policy "client_members: attached read" on public.client_members for select using (public.can_see_client(client_id));
create policy "client_members: agent side manage" on public.client_members for all
  using (public.is_client_agent(client_id)) with check (public.is_client_agent(client_id));

create policy "profiles: attached read" on public.client_profiles for select using (public.can_see_client(client_id));
create policy "profiles: attached add revision" on public.client_profiles for insert
  with check (public.can_see_client(client_id) and updated_by = auth.uid());

-- Private notes: agent side ONLY — never client members, regardless of URL.
create policy "notes: agent side read" on public.agent_notes for select using (public.is_client_agent(client_id));
create policy "notes: agent side write" on public.agent_notes for insert
  with check (public.is_client_agent(client_id) and author_id = auth.uid());

-- Public agent pages: anyone may read ENABLED pages; owners manage their own.
create policy "pages: public read enabled" on public.agent_pages for select using (enabled or user_id = auth.uid());
create policy "pages: owner manage" on public.agent_pages for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Leads: the receiving agent reads their own; inserts only via the server (service role).
create policy "leads: agent reads own" on public.leads for select using (agent_user_id = auth.uid());
