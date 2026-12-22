-- Embeddable search widget: each agent page lists the https sites allowed to frame
-- /embed/<slug>. Read publicly only for enabled pages (existing policy); owner edits.
-- Rollback: alter table public.agent_pages drop column embed_domains;
alter table public.agent_pages
  add column if not exists embed_domains text[] not null default '{}'
  check (cardinality(embed_domains) <= 20);
