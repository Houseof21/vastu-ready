-- Phase 3: safe server-side operations for teams and invites (security definer,
-- fixed search_path, authorization checked inside). Raw invite tokens are returned
-- ONCE to the creator and only their SHA-256 hash is stored.
-- Rollback: drop function public.create_organization, public.create_invite,
--   public.accept_invite, public.revoke_invite, public.create_client_with_profile;

create or replace function public.create_organization(p_name text, p_seat_limit integer default 1)
returns uuid language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  insert into public.organizations(name, seat_limit) values (trim(p_name), greatest(1, least(coalesce(p_seat_limit, 1), 500))) returning id into oid;
  insert into public.memberships(org_id, user_id, role) values (oid, auth.uid(), 'owner');
  return oid;
end $$;

-- Org invites (role admin/agent) need owner/admin; client invites (buyer/household)
-- need the client's agent side. Returns the raw token once.
create or replace function public.create_invite(p_org uuid, p_client uuid, p_role text, p_days integer default 7)
returns text language plpgsql security definer set search_path = public as $$
declare raw text; begin
  if p_role in ('admin','agent') then
    if p_org is null or coalesce(public.org_role(p_org), '') not in ('owner','admin') then raise exception 'Not allowed' using errcode = '42501'; end if;
  elsif p_role in ('buyer','household') then
    if p_client is null or not public.is_client_agent(p_client) then raise exception 'Not allowed' using errcode = '42501'; end if;
  else raise exception 'Invalid role'; end if;
  raw := encode(gen_random_bytes_compat(24), 'hex');
  insert into public.invites(token_hash, org_id, client_id, role, expires_at, created_by)
    values (encode(sha256(convert_to(raw, 'UTF8')), 'hex'), case when p_role in ('admin','agent') then p_org end,
            case when p_role in ('buyer','household') then p_client end, p_role,
            now() + make_interval(days => greatest(1, least(coalesce(p_days, 7), 30))), auth.uid());
  return raw;
end $$;

create or replace function public.accept_invite(p_token text)
returns text language plpgsql security definer set search_path = public as $$
declare inv public.invites%rowtype;
begin
  if auth.uid() is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  select * into inv from public.invites where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if not found or inv.revoked_at is not null or inv.used_at is not null or inv.expires_at < now() then
    raise exception 'Invite is invalid, expired, revoked or already used' using errcode = '22023';
  end if;
  if inv.org_id is not null then
    insert into public.memberships(org_id, user_id, role) values (inv.org_id, auth.uid(), inv.role)
      on conflict (org_id, user_id) do update set role = excluded.role, status = 'active';
  else
    insert into public.client_members(client_id, user_id, role) values (inv.client_id, auth.uid(), inv.role)
      on conflict do nothing;
  end if;
  update public.invites set used_at = now() where token_hash = inv.token_hash;
  return inv.role;
end $$;

create or replace function public.revoke_invite(p_token_hash text)
returns void language plpgsql security definer set search_path = public as $$
declare inv public.invites%rowtype;
begin
  select * into inv from public.invites where token_hash = p_token_hash;
  if not found then return; end if;
  if (inv.org_id is not null and public.org_role(inv.org_id) in ('owner','admin'))
     or (inv.client_id is not null and public.is_client_agent(inv.client_id)) then
    update public.invites set revoked_at = now() where token_hash = p_token_hash;
  else raise exception 'Not allowed' using errcode = '42501'; end if;
end $$;

-- Create a client assigned to the caller, with its first profile version.
create or replace function public.create_client_with_profile(p_org uuid, p_name text, p_criteria jsonb, p_stage text default 'active')
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if not public.is_org_member(p_org) then raise exception 'Not allowed' using errcode = '42501'; end if;
  insert into public.clients(org_id, assigned_agent_id, display_name, stage)
    values (p_org, auth.uid(), trim(p_name), coalesce(p_stage, 'active')) returning id into cid;
  if p_criteria is not null then
    insert into public.client_profiles(client_id, version, criteria, updated_by) values (cid, 1, p_criteria, auth.uid());
  end if;
  return cid;
end $$;

-- Random bytes without depending on pgcrypto's gen_random_bytes (portable).
create or replace function public.gen_random_bytes_compat(n integer) returns bytea
  language sql volatile as $$
  select decode(string_agg(replace(gen_random_uuid()::text, '-', ''), ''), 'hex')
  from generate_series(1, (n + 15) / 16)
$$;

revoke all on function public.create_organization(text, integer) from public;
revoke all on function public.create_invite(uuid, uuid, text, integer) from public;
revoke all on function public.accept_invite(text) from public;
revoke all on function public.revoke_invite(text) from public;
revoke all on function public.create_client_with_profile(uuid, text, jsonb, text) from public;
grant execute on function public.create_organization(text, integer) to authenticated;
grant execute on function public.create_invite(uuid, uuid, text, integer) to authenticated;
grant execute on function public.accept_invite(text) to authenticated;
grant execute on function public.revoke_invite(text) to authenticated;
grant execute on function public.create_client_with_profile(uuid, text, jsonb, text) to authenticated;
