-- Shared Home-Shopping Workspace (design spec §5A). Extends 0009 without dropping
-- or rewriting any rows:
--   * client_homes: source, note, external (user-typed) listing reference, archive.
--   * client_ratings: per-person 1–5 rating (own row only; clear = delete).
--   * client_reactions: adds 'interested' and 'shortlist'; own row can be deleted (undo).
--   * client_comments: replies, edit and soft delete of your own messages.
--   * client_tours: 'suggested' and 'scheduled' (scheduled needs a real time), full
--     audit trail in client_tour_events, cancel via RPC.
--   * client_home_assessments: agent-only private view of a home.
--   * workspace_events: written only by triggers (ids + types, no message bodies);
--     rating/decision edits update their row rather than adding new ones.
--   * notification_reads / notification_prefs: per user; email is off by default.
-- Rollback: drop table public.notification_prefs, public.notification_reads,
--   public.workspace_events, public.client_home_assessments, public.client_tour_events,
--   public.client_ratings; drop function public.cancel_tour,
--   public.ws_trg_*; then drop the added columns/constraints below.

-- ---- homes ---------------------------------------------------------------------
alter table public.client_homes
  add column if not exists source text check (source in ('buyer','agent','system')),
  add column if not exists note text check (length(note) <= 500),
  add column if not exists external_address text check (length(external_address) <= 300),
  add column if not exists external_url text check (external_url is null or (external_url ~ '^https?://' and length(external_url) <= 1000)),
  add column if not exists archived_at timestamptz,
  add column if not exists last_activity_at timestamptz not null default now();
-- Existing rows: anyone who isn't a client member added it from the agent side.
update public.client_homes h set source = case when exists (
  select 1 from public.client_members m where m.client_id = h.client_id and m.user_id = h.added_by) then 'buyer' else 'agent' end
  where source is null;
alter table public.client_homes alter column source set not null;

-- When the app doesn't say, the source follows who is adding.
create or replace function public.ws_trg_home_source() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.source is null then
    new.source := case when public.is_client_agent(new.client_id) then 'agent' else 'buyer' end;
  end if;
  return new;
end $$;
drop trigger if exists home_source on public.client_homes;
create trigger home_source before insert on public.client_homes for each row execute function public.ws_trg_home_source();

-- The recorded source must match who is adding: buyers add 'buyer' homes; only the
-- agent side can add 'agent' homes or 'system' suggestions.
drop policy if exists "homes: attached add" on public.client_homes;
create policy "homes: attached add" on public.client_homes for insert with check (
  public.can_see_client(client_id) and added_by = auth.uid() and archived_at is null
  and (source = 'buyer' and not public.is_client_agent(client_id) or source in ('agent','system') and public.is_client_agent(client_id))
);

-- Archive is agent-side only (buyers use Pass, which is per person).
create policy "homes: agent side archive" on public.client_homes for update
  using (public.is_client_agent(client_id)) with check (public.is_client_agent(client_id));

-- ---- ratings -------------------------------------------------------------------
create table if not exists public.client_ratings (
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  updated_at timestamptz not null default now(),
  primary key (client_id, property_id, user_id)
);
alter table public.client_ratings enable row level security;
create policy "ratings: attached read" on public.client_ratings for select using (public.can_see_client(client_id));
create policy "ratings: own insert" on public.client_ratings for insert with check (public.can_see_client(client_id) and user_id = auth.uid());
create policy "ratings: own update" on public.client_ratings for update using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_see_client(client_id));
create policy "ratings: own delete" on public.client_ratings for delete using (user_id = auth.uid());

-- ---- decisions (reactions) -----------------------------------------------------
alter table public.client_reactions drop constraint if exists client_reactions_reaction_check;
alter table public.client_reactions add constraint client_reactions_reaction_check
  check (reaction in ('love','like','pass','interested','shortlist'));
create policy "reactions: own delete" on public.client_reactions for delete using (user_id = auth.uid());

-- ---- comments: replies, edit, soft delete ----------------------------------------
alter table public.client_comments
  add column if not exists parent_id uuid references public.client_comments(id) on delete set null,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz;
alter table public.client_comments drop constraint if exists client_comments_body_check;
alter table public.client_comments add constraint client_comments_body_check
  check ((deleted_at is null and length(body) between 1 and 2000) or (deleted_at is not null and body = ''));
create policy "comments: own edit" on public.client_comments for update
  using (author_id = auth.uid()) with check (author_id = auth.uid() and public.can_see_client(client_id));

-- Authors may change only the body / edited / deleted markers.
create or replace function public.ws_trg_comment_guard() returns trigger language plpgsql as $$
begin
  if new.client_id <> old.client_id or new.property_id <> old.property_id or new.author_id <> old.author_id
     or new.created_at <> old.created_at or new.parent_id is distinct from old.parent_id then
    raise exception 'Only the message text can change';
  end if;
  if old.deleted_at is not null then raise exception 'Deleted messages cannot be edited'; end if;
  return new;
end $$;
drop trigger if exists comment_guard on public.client_comments;
create trigger comment_guard before update on public.client_comments for each row execute function public.ws_trg_comment_guard();

-- Replies must point at a message on the same home.
create or replace function public.ws_trg_comment_parent() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.parent_id is not null and not exists (
    select 1 from public.client_comments p where p.id = new.parent_id and p.client_id = new.client_id and p.property_id = new.property_id
  ) then raise exception 'Reply target not found'; end if;
  return new;
end $$;
drop trigger if exists comment_parent on public.client_comments;
create trigger comment_parent before insert on public.client_comments for each row execute function public.ws_trg_comment_parent();

-- ---- tours ---------------------------------------------------------------------
alter table public.client_tours drop constraint if exists client_tours_status_check;
alter table public.client_tours add constraint client_tours_status_check
  check (status in ('requested','suggested','scheduled','confirmed','completed','cancelled'));
alter table public.client_tours
  add column if not exists scheduled_for timestamptz,
  add column if not exists preferred_times text check (length(preferred_times) <= 200);
alter table public.client_tours add constraint client_tours_scheduled_needs_time
  check (status <> 'scheduled' or scheduled_for is not null) not valid;
alter table public.client_tours validate constraint client_tours_scheduled_needs_time;

-- Buyers request; the agent side suggests. Nobody inserts a booked tour directly.
drop policy if exists "tours: attached request" on public.client_tours;
create policy "tours: attached request" on public.client_tours for insert
  with check (
    public.can_see_client(client_id) and requested_by = auth.uid()
    and (status = 'requested' or (status = 'suggested' and public.is_client_agent(client_id)))
    and scheduled_for is null
  );

create table if not exists public.client_tour_events (
  id bigint generated always as identity primary key,
  tour_id uuid not null references public.client_tours(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  by_user uuid references auth.users(id) on delete set null,
  to_status text not null,
  scheduled_for timestamptz,
  note text,
  at timestamptz not null default now()
);
alter table public.client_tour_events enable row level security;
create policy "tour events: attached read" on public.client_tour_events for select using (public.can_see_client(client_id));
-- No insert/update/delete policies: rows come only from the trigger below.

-- Anyone attached can cancel (requests or appointments); the reason is audited.
create or replace function public.cancel_tour(p_tour uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare t public.client_tours;
begin
  select * into t from public.client_tours where id = p_tour;
  if t.id is null or not public.can_see_client(t.client_id) then raise exception 'Tour not found'; end if;
  if t.status in ('cancelled','completed') then raise exception 'This tour is closed'; end if;
  perform set_config('ws.note', coalesce(left(p_note, 500), ''), true);
  update public.client_tours set status = 'cancelled' where id = p_tour;
end $$;
revoke all on function public.cancel_tour(uuid, text) from public;
grant execute on function public.cancel_tour(uuid, text) to authenticated;

-- ---- agent-only private assessment -----------------------------------------------
create table if not exists public.client_home_assessments (
  client_id uuid not null references public.clients(id) on delete cascade,
  property_id text not null,
  rating smallint check (rating between 1 and 5),
  note text check (length(note) <= 2000),
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (client_id, property_id)
);
alter table public.client_home_assessments enable row level security;
create policy "assessments: agent side only" on public.client_home_assessments for all
  using (public.is_client_agent(client_id)) with check (public.is_client_agent(client_id));

-- ---- activity events (trigger-written) ---------------------------------------------
create table if not exists public.workspace_events (
  client_id uuid not null references public.clients(id) on delete cascade,
  id text not null,
  type text not null,
  actor_id uuid references auth.users(id) on delete set null,
  property_id text,
  ref_id text,
  at timestamptz not null default now(),
  primary key (client_id, id)
);
create index if not exists workspace_events_at on public.workspace_events (client_id, at desc);
alter table public.workspace_events enable row level security;
create policy "events: attached read" on public.workspace_events for select using (public.can_see_client(client_id));
-- No write policies: clients can't forge or erase activity.

-- One trigger function writes every event. It is a trigger function, so it can't be
-- called directly; there is no other path to write workspace_events.
create or replace function public.ws_trg_events() returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_client uuid := coalesce(new.client_id, old.client_id);
  v_id text; v_type text; v_actor uuid := auth.uid(); v_prop text; v_ref text;
begin
  if tg_table_name = 'client_homes' then
    v_prop := new.property_id;
    if tg_op = 'INSERT' then
      v_id := 'added:' || new.property_id; v_type := 'home_added';
    elsif new.archived_at is distinct from old.archived_at then
      v_id := 'archive:' || new.property_id; v_type := case when new.archived_at is null then 'restored' else 'archived' end;
    end if;
  elsif tg_table_name in ('client_ratings','client_reactions') then
    if tg_op = 'DELETE' then
      delete from public.workspace_events where client_id = old.client_id
        and id = (case when tg_table_name = 'client_ratings' then 'rated:' else 'decided:' end) || old.property_id || ':' || old.user_id;
      return old;
    end if;
    v_prop := new.property_id; v_actor := new.user_id;
    v_type := case when tg_table_name = 'client_ratings' then 'rated' else 'decided' end;
    v_id := v_type || ':' || new.property_id || ':' || new.user_id;
  elsif tg_table_name = 'client_comments' then
    if tg_op = 'INSERT' then
      v_prop := new.property_id; v_actor := new.author_id; v_ref := new.id::text;
      v_id := 'comment:' || new.id; v_type := case when new.parent_id is null then 'commented' else 'replied' end;
    elsif new.deleted_at is not null and old.deleted_at is null then
      delete from public.workspace_events where client_id = new.client_id and id = 'comment:' || new.id;
    end if;
  elsif tg_table_name = 'client_tours' then
    if tg_op = 'INSERT' or new.status is distinct from old.status or new.scheduled_for is distinct from old.scheduled_for then
      insert into public.client_tour_events (tour_id, client_id, by_user, to_status, scheduled_for, note)
      values (new.id, new.client_id, auth.uid(), new.status, new.scheduled_for, nullif(current_setting('ws.note', true), ''));
      v_prop := new.property_id; v_ref := new.id::text;
      v_id := 'tour:' || new.id || ':' || new.status || coalesce(':' || new.scheduled_for::text, '');
      v_type := case
        when new.status = 'requested' then 'tour_requested'
        when new.status = 'suggested' then 'tour_suggested'
        when new.status in ('scheduled','confirmed') and tg_op = 'UPDATE' and old.status in ('scheduled','confirmed') then 'tour_rescheduled'
        when new.status in ('scheduled','confirmed') then 'tour_scheduled'
        when new.status = 'completed' then 'tour_completed'
        else 'tour_cancelled' end;
    end if;
  end if;
  if v_id is not null then
    insert into public.workspace_events (client_id, id, type, actor_id, property_id, ref_id, at)
    values (v_client, v_id, v_type, v_actor, v_prop, v_ref, now())
    on conflict (client_id, id) do update set type = excluded.type, actor_id = excluded.actor_id, at = excluded.at;
    if tg_table_name <> 'client_homes' then
      update public.client_homes set last_activity_at = now() where client_id = v_client and property_id = v_prop;
    end if;
  end if;
  return coalesce(new, old);
end $$;

drop trigger if exists ev_homes on public.client_homes;
create trigger ev_homes after insert or update on public.client_homes for each row execute function public.ws_trg_events();
drop trigger if exists ev_ratings on public.client_ratings;
create trigger ev_ratings after insert or update or delete on public.client_ratings for each row execute function public.ws_trg_events();
drop trigger if exists ev_reactions on public.client_reactions;
create trigger ev_reactions after insert or update or delete on public.client_reactions for each row execute function public.ws_trg_events();
drop trigger if exists ev_comments on public.client_comments;
create trigger ev_comments after insert or update on public.client_comments for each row execute function public.ws_trg_events();
drop trigger if exists ev_tours on public.client_tours;
create trigger ev_tours after insert or update on public.client_tours for each row execute function public.ws_trg_events();

-- Agent side only may change tour status to scheduled/completed (0009 policy), and a
-- buyer-side member can only reach 'cancelled' through cancel_tour().

-- ---- read state & preferences --------------------------------------------------
create table if not exists public.notification_reads (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  scope text not null check (length(scope) <= 200), -- 'all' or a property id
  read_at timestamptz not null default now(),
  primary key (user_id, client_id, scope)
);
alter table public.notification_reads enable row level security;
create policy "reads: own" on public.notification_reads for all
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_see_client(client_id));

create table if not exists public.notification_prefs (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  email boolean not null default false,
  muted text[] not null default '{}',
  primary key (user_id, client_id)
);
alter table public.notification_prefs enable row level security;
create policy "prefs: own" on public.notification_prefs for all
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.can_see_client(client_id));
