-- Live updates for shared workspaces: publish workspace_events to Supabase Realtime.
-- Realtime applies the table's RLS, so people only receive events for workspaces they
-- can already read. Skipped where the publication doesn't exist (e.g. local tests).
-- Rollback: alter publication supabase_realtime drop table public.workspace_events;
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.workspace_events;
  end if;
exception when duplicate_object then null;
end $$;
