// Applies every migration to an in-memory Postgres (PGlite) with minimal Supabase
// stand-ins (auth.users, auth.uid(), roles), then runs the RLS test module.
// Usage: npm run test:db
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
const dir = process.argv[2];
const db = new PGlite();
// Minimal Supabase stand-ins: auth.users, auth.uid() from a session setting, roles.
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.sub', true), '')::uuid $$;
  create role authenticated; create role anon; create role service_role bypassrls;
  grant usage on schema public, auth to authenticated, anon, service_role;
`);
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  try { await db.exec(fs.readFileSync(`${dir}/${f}`, "utf8").replace(/create extension if not exists "pgcrypto";/g, "-- pgcrypto provided by Supabase; gen_random_uuid() is core in PG13+")); console.log("OK  ", f); }
  catch (e) { console.log("FAIL", f, "-", e.message); process.exitCode = 1; }
}
if (process.argv[3]) {
  const t = await import(new URL(process.argv[3], import.meta.url).href);
  await t.default(db);
}
