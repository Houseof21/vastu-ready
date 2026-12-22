-- Builder partner inventory: the builder's own CSVs (plans, lots, lot×plan compatibility)
-- stored as submitted and re-validated by the app on every read, scoped to a team.
-- Rollback: drop table public.builder_inventories;
create table if not exists public.builder_inventories (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  source_label text not null check (length(source_label) between 1 and 200),
  plans_csv text not null check (length(plans_csv) <= 1000000),
  lots_csv text not null check (length(lots_csv) <= 1000000),
  compat_csv text not null default '' check (length(compat_csv) <= 4000000),
  imported_by uuid references auth.users(id) on delete set null,
  imported_at timestamptz not null default now()
);
create index if not exists builder_inventories_org on public.builder_inventories (org_id, imported_at desc);
alter table public.builder_inventories enable row level security;
create policy "builder inv: members read" on public.builder_inventories for select using (public.is_org_member(org_id));
create policy "builder inv: members import" on public.builder_inventories for insert
  with check (public.is_org_member(org_id) and imported_by = auth.uid());
create policy "builder inv: admins remove" on public.builder_inventories for delete
  using (coalesce(public.org_role(org_id), '') in ('owner','admin'));
