-- 0016: Starter / Pro / Team (per seat) / Brokerage (per seat) plans.
--  * subscriptions gains the new plan ids, a seat count (from Stripe) and the
--    organization a Team/Brokerage subscription pays for.
--  * Active members of a paid team can read that team's subscription row, so
--    their access comes from the team's plan (RLS; still read-only).
--  * organizations.seat_limit can no longer be changed by users: it is set from
--    the paid seat count by apply_subscription_seats (service role / definer).
--  * Starter caps active clients per agent (mirrors STARTER_ACTIVE_CLIENT_LIMIT).
-- Numbered 0016 so it applies after 0015 (push) whichever branch merges first.
-- Rollback: drop trigger clients_starter_limit on public.clients;
--   drop trigger organizations_seat_guard on public.organizations;
--   drop function public.enforce_starter_client_limit, public.guard_seat_limit,
--     public.apply_subscription_seats, public.claim_team_seats;
--   drop policy "read team subscription" on public.subscriptions;
--   alter table public.subscriptions drop column seats, drop column org_id;
--   (restore the 0003 plan check and the 0008 create_organization).

alter table public.subscriptions drop constraint if exists subscriptions_plan_check;
alter table public.subscriptions add constraint subscriptions_plan_check
  check (plan in ('free', 'starter', 'pro', 'team', 'brokerage'));
alter table public.subscriptions add column if not exists seats integer not null default 1 check (seats between 1 and 500);
alter table public.subscriptions add column if not exists org_id uuid references public.organizations(id) on delete set null;
create index if not exists subscriptions_org_idx on public.subscriptions (org_id) where org_id is not null;

drop policy if exists "read team subscription" on public.subscriptions;
create policy "read team subscription" on public.subscriptions
  for select using (org_id is not null and public.is_org_member(org_id));

-- ---- Seat limit is billing-owned ---------------------------------------------------
create or replace function public.guard_seat_limit() returns trigger
  language plpgsql set search_path = public as $$
begin
  if new.seat_limit is distinct from old.seat_limit and current_user in ('authenticated', 'anon') then
    raise exception 'Seats are managed through billing' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists organizations_seat_guard on public.organizations;
create trigger organizations_seat_guard before update on public.organizations
  for each row execute function public.guard_seat_limit();

-- New teams always start with one seat; paid seats are applied from the subscription.
create or replace function public.create_organization(p_name text, p_seat_limit integer default 1)
returns uuid language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into public.organizations(name, seat_limit) values (trim(p_name), 1) returning id into oid;
  insert into public.memberships(org_id, user_id, role) values (oid, auth.uid(), 'owner');
  perform public.apply_subscription_seats(auth.uid());
  return oid;
end $$;

-- Link a user's active Team/Brokerage subscription to the team they own and set
-- its seat limit to the paid seat count. Any other state releases the link and
-- returns the team to one seat (existing members are kept; new ones are blocked).
create or replace function public.apply_subscription_seats(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s record; oid uuid;
begin
  -- Service role / definer callers have no auth.uid(); a signed-in user may only sync themselves.
  if auth.uid() is not null and auth.uid() <> p_user then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select plan, status, seats into s from public.subscriptions where user_id = p_user;
  if not found then return; end if;
  select m.org_id into oid from public.memberships m
    where m.user_id = p_user and m.role = 'owner' and m.status = 'active'
    order by m.created_at limit 1;
  if s.plan in ('team', 'brokerage') and s.status in ('active', 'trialing', 'past_due') and oid is not null then
    update public.subscriptions set org_id = oid where user_id = p_user;
    update public.organizations set seat_limit = greatest(1, least(s.seats, 500)) where id = oid;
  else
    update public.subscriptions set org_id = null where user_id = p_user;
    if oid is not null then update public.organizations set seat_limit = 1 where id = oid; end if;
  end if;
end $$;

-- Signed-in owners can re-apply their own subscription (e.g. right after creating a team).
create or replace function public.claim_team_seats() returns void
  language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  perform public.apply_subscription_seats(auth.uid());
end $$;

-- Supabase grants new functions to anon/authenticated by default; revoke explicitly.
revoke all on function public.apply_subscription_seats(uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'revoke execute on function public.apply_subscription_seats(uuid) from anon, authenticated';
  end if;
end $$;
revoke all on function public.claim_team_seats() from public;
grant execute on function public.claim_team_seats() to authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.apply_subscription_seats(uuid) to service_role';
  end if;
end $$;

-- ---- Starter active-client cap ------------------------------------------------------
-- Applies only when the assigned agent's own subscription is an active Starter and
-- the client's team has no active Team/Brokerage plan. No subscription row → no cap
-- (billing off, or access is already blocked by the paid-route gate).
create or replace function public.enforce_starter_client_limit() returns trigger
  language plpgsql security definer set search_path = public as $$
declare s record; n integer; lim constant integer := 15;
begin
  if new.assigned_agent_id is null or new.stage in ('closed', 'archived') then return new; end if;
  if tg_op = 'UPDATE' and old.assigned_agent_id is not distinct from new.assigned_agent_id
     and old.stage not in ('closed', 'archived') then return new; end if;
  if exists (select 1 from public.subscriptions t where t.org_id = new.org_id
             and t.plan in ('team', 'brokerage') and t.status in ('active', 'trialing', 'past_due')) then
    return new;
  end if;
  select plan, status into s from public.subscriptions where user_id = new.assigned_agent_id;
  if not found or s.plan <> 'starter' or s.status not in ('active', 'trialing', 'past_due') then return new; end if;
  select count(*) into n from public.clients c
    where c.assigned_agent_id = new.assigned_agent_id and c.stage not in ('closed', 'archived') and c.id <> new.id;
  if n >= lim then
    raise exception 'Starter includes up to % active clients. Close or archive a client, or upgrade to Pro.', lim
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists clients_starter_limit on public.clients;
create trigger clients_starter_limit before insert or update of stage, assigned_agent_id on public.clients
  for each row execute function public.enforce_starter_client_limit();
