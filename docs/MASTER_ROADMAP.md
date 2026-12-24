# Vastu Ready — Master Roadmap & Checklist
> **2026-12-23: product renamed to Revasa** (formerly Vastu Ready). Visible name, icons, emails and mobile app ids (`com.revasa.app`) changed; route paths, stored browser keys (`vastu-ready:*`), database names, the Vercel/GitHub project names and the scoring methodology id were intentionally kept. Trademark clearance pending.


Source of truth for the master product brief (Vastu_Ready_Master_Claude_Prompt.md).
Status legend: ✅ implemented + tested · 🟡 partial · 🔌 built, blocked on keys/approval ·
⏳ planned · ⛔ needs owner decision. Nothing here is marked done without a passing test.

## Phase 0 — Audit baseline (2026-12-18)

- Branch `feat/master-phase1` from `feat/billing-mls-alerts` (unmerged; contains
  billing, MLS catalog, alerts). `main` = live demo at vastu-ready.vercel.app.
- Next.js 16.3.8, React 19.2.8, TypeScript 5, Tailwind 4, Supabase SSR, Stripe 23.4,
  Vitest 5. Baseline: 18 files / **134 tests passing**, tsc, eslint, `next build` green.
- Migrations present: 0001_init, 0002_user_state (per-user JSONB), 0003_billing,
  0004_alerts. State: localStorage + optional Supabase JSONB mirror.
- No external service configured in production (feed shows fictional homes).
- Audit findings that Phase 1 fixes:
  - Hot sheet sorts by `updatedAt` → an edited listing re-ranks as "new" (violates AT-1).
  - Saved search is a flat hard/flexible model; facing is the only
    required/preferred toggle; no Avoid, no per-level layout, no unknown handling.
  - `matchesHard` collapses unknown into fail; no "potential match" bucket.
  - Vastu is scored for every profile (no true opt-out).
  - Property facts are bare numbers (0 = unknown); only Vastu attrs carry provenance.

## Architecture decisions (Phase 1)

- `domain/evidence.ts` — `Evidence<T>` (value | unknown, state: confirmed / reported /
  estimated / conflicting / unknown, source, observedAt, optional confidence, conflicts).
  Source precedence per attribute; manual confirmation outranks inference; disagreement
  at the top tier → `conflicting` (never silently overwritten).
- `domain/criteria.ts` — schema-versioned `SearchCriteria` (v2): rules over a typed
  field catalog, each Required / Preferred / Avoid / No preference, OR groups via
  multi-value, explicit Vastu opt-in (`vastuEnabled=false` removes Vastu rules AND
  scoring). Validation flags contradictions before save. Lossless migration from
  legacy `SavedSearch` (hard → required; facing mode preserved).
- `domain/match.ts` — one evaluator used by Discover, searches, Hot Sheet client
  matches, reverse match and alerts. Buckets: confirmed / potential / fail. Estimated
  evidence never satisfies a Required rule. Preference score = passed weight / total
  preferred weight (unknown adds nothing — cannot inflate). Completeness reported separately.
- `domain/nl-search.ts` — deterministic parser → editable chips + clarifications;
  never applies ambiguous terms silently; optional LLM later behind a flag.
- `domain/activity.ts` — Hot Sheet 2.0: listed-at with precision (datetime/date/unknown),
  first-observed, modified, events from snapshot diffs (new / recently discovered /
  price / status / back on market), chronological ordering with stable tie-break,
  cursor pagination, per-user review state (seen ≠ reviewed, per-event review, undo,
  session baseline for "since last visit").
- RESO mapping (verified standard names: MainLevelBedrooms, OnMarketTimestamp,
  OnMarketDate, OriginalEntryTimestamp, PoolPrivateYN, PoolCommunityYN). Doorify's
  actual field population is UNVERIFIED until approved access; adapter treats absent
  fields as unknown.

## Phase 1 (P0) checklist — status 2026-12-18 (branch `feat/master-phase1`)

Test evidence: `npx vitest run` → 24 files / **197 tests passing** (baseline 134);
`tsc`, `eslint`, `next build` green; Playwright + Chrome browser flow (desktop 1366px
+ mobile 375px): search → clarify → buckets → save → reopen; Hot Sheet tabs/windows,
review → undo, review persists across reload, 0px horizontal overflow, 0 console errors.

| Item | Status | Notes |
|---|---|---|
| Roadmap + baseline | ✅ | this file |
| Evidence model, source precedence, conflicts | ✅ | `domain/evidence.ts`; tests in match.test.ts |
| Criteria schema v2, validation, sanitization, legacy migration | ✅ | `domain/criteria.ts`; AT-11 migration covered |
| 3-bucket evidence-aware matching (AT-4…7) | ✅ | `domain/match.ts`; estimated never confirms |
| Conversational search, deterministic (AT-12 parser part) | ✅ | `domain/nl-search.ts`; no AI key needed; LLM path ⏳ |
| Hot Sheet chronology / events / cursor pagination (AT-1, AT-2) | ✅ | `domain/activity.ts` |
| Per-user review state, bulk scope + undo, cross-device (AT-3) | ✅ | stored in owner-scoped `user_state` |
| Demo activity dataset (fictional, timestamps, per-level rooms, gaps, conflicts) | ✅ | `data/demo-activity.ts`, demo details in `data/demo.ts` |
| Dream Home Search Builder UI | ✅ | `/search`, saved-search create/edit |
| Results in buckets + near misses | ✅ | `components/search/match-results.tsx` |
| Hot Sheet 2.0 UI | ✅ | tabs, time windows (ET), new-activity affordance, stale banner |
| Reverse matching / client-match counts (AT-8) | ✅ | `domain/reverse-match.ts`; per agent's own client profiles |
| Alerts + client shortlist on the shared engine | ✅ | alerts send CONFIRMED matches only |
| Live MLS activity sync (idempotent, watermark after persist) | 🔌 | code + migration 0005; needs Trestle creds + Supabase |
| RESO mapping (chronology + layout) | 🟡 | standard names mapped; Doorify field population unverified — see docs/MLS_FIELD_MAPPING.md |
| Automated estimated-facing pipeline | 🔌 | decisions ✅ tested; batch job + migration 0006 need live listings; accuracy benchmark ⏳ |
| Buyer ↔ agent co-editing one profile across accounts | ⏳ | today a profile lives in one user's state; needs shared tables + invites (Phase 2/3 tenancy) |
| Landing / app shell refresh | ⏳ | nav updated; public landing rework not started |
| Map view, filter presets, list/table toggle on Hot Sheet | ⏳ | |
| Agent timezone setting (display is fixed to America/New_York) | ⏳ | |

## Phase 3 (P2) checklist — status 2026-12-18 (branch `feat/master-phase3`)

Test evidence: `npx vitest run` 28 files / **224 tests**; **`npm run test:db`**: all 8
migrations applied to real Postgres (PGlite) + **56 RLS/RPC tests passing** (9 migrations); browser:
demo agent page, 404 for unknown slug, lead API 400/503/400(honeypot), pipeline stage
move with history; 0 console errors; 0px mobile overflow.

Found + fixed: migration 0001 could never apply (enum `data_source` lacked its own
default `'mock'`); it cannot have run anywhere, so it was corrected in place.

| Item | Status | Notes |
|---|---|---|
| Multi-tenant schema: orgs, seats, memberships, clients, assignment, household members, versioned profiles, private notes, invites, agent pages, leads | ✅ (DB) | migration 0007; RLS verified by tests (cross-tenant, notes, seat limit, consent) |
| Migration + RLS test harness | ✅ | `supabase/tests/`, `npm run test:db` |
| Client pipeline (stages, history, consent, real signals) | ✅ | `/pipeline`, `domain/crm.ts`; CRM never in client view |
| Agent public page + consented lead capture | 🔌 | `/a/[slug]`, `/api/leads`; demo page `/a/demo`; live needs Supabase service role + page row |
| Team RPCs: create team, invites (hashed, single-use, expiring, revocable), accept, client+profile create | ✅ (DB) | migration 0008; **37 DB tests** incl. a caught NULL-role bypass (fixed) |
| Data access layer over shared tables (RLS as the user) | 🔌 | `lib/team-repo.ts`; needs Supabase configured |
| Settings → Team (seats in use, members, invite link) + `/join` | 🔌 | honest "accounts not on" state in demo |
| Move local clients/searches/notes into team tables (previewed, local copies kept) | 🔌 | `domain/team-migration.ts` (tested) + Settings action |
| Agent page editor in Settings | 🔌 | upsert under RLS; `/a/[slug]` reads enabled pages |
| Shared client collaboration schema: homes, comments, reactions (+pass reasons), tour requests, agent-only tasks | ✅ (DB) | migration 0009; **56 DB tests** total (buyers can't confirm tours, see tasks/notes, or act as others) |
| Shared client workspace UI (`/team/clients/[id]`): versioned profile, matches, sharing, reactions, comments, tours, notes/tasks, people + client invites | 🔌 | `components/team/*`, `lib/shared-client-repo.ts`; typechecked + demo-mode verified; **not yet exercised end-to-end against a live Supabase** |
| Shared clients list on Clients page | 🔌 | hidden unless signed in with accounts |
| Pricing: Starter $79 · Pro $149 · Brokerage graduated per seat 1–10 $109 / 11–20 $99 / 21–50 $89 / 51–100 $79, 101+ custom; Team retired for new customers (owner 2026-12-23) | ✅ (code, branch feat/brokerage-pricing) | `src/config/plans.ts`, `/pricing` seat picker; owner approved pricing 2026-12-21; live once Stripe prices exist |
| Stripe seat quantity / proration, team seat sync, Starter 15-active-client cap | ✅ (code + DB) | migration 0016, `/api/billing/seats`, webhook → `apply_subscription_seats`; teammates inherit Team/Brokerage plans via RLS; seat limit no longer user-editable; DB-tested |
| Branded printable report (PDF via browser) | ✅ | `/report/[id]`; demo label, sources, disclaimers; header hidden in print |
| Embeddable search/Vastu widget | ⏳ | |
| CRM / calendar / showing-service connectors | ⛔ | need vendor approval + credentials (e.g. Follow Up Boss) |
| Brokerage analytics (privacy-safe, sample sizes shown) | ⏳ | |

## Phase 4 (P3) checklist — status 2026-12-18 (branch `feat/master-phase4`)

Test evidence: 29 files / **231 tests**; DB 56 tests; browser: new-construction buckets,
cost panel, 0 console errors.

| Item | Status | Notes |
|---|---|---|
| Ownership cost calculator (editable, provided vs estimate, PMI rule, fixture-checked P&I) | ✅ | `domain/ownership-cost.ts`, property page panel |
| Transaction checklist (agent-entered dates with source, states, history, agent-only) | ✅ | `domain/transaction.ts`, workspace Transaction tab; no legal deadlines assumed |
| New construction: lots/plans/compatibility, builder-confirmed facing only, itemized price + as-of, stale flag | ✅ (demo data) | `domain/builder.ts`, `/new-construction`; fictional builders; no builder feed |
| Builder partner portal / CSV import | ⏳ | |
| Property potential / renovation concepts | ⏳ | |
| Secure document vault + inspection summaries | ⏳ | needs Supabase Storage policies + approved AI provider for summaries |
| Lifestyle routing / school data | ⛔ | needs licensed routing + school-boundary sources |
| Comps / value context from licensed data | ⛔ | needs licensed comps source (demo comps remain labeled sample data) |
| Post-close reminders, referrals, API/marketplace | ⏳ | |

## Phase 4 (original notes)

Planned; see master prompt. Not started. Blocked items will be listed here as they
are reached (CRM connectors, calendar/showing services, e-sign, routing, AI provider,
comps licensing, builder feeds).

## Phase 2 (P1) checklist — status 2026-12-18 (branch `feat/master-phase2`)

Test evidence: 27 files / **217 tests passing**; tsc, eslint, build green; Playwright
flow: load fictional demo clients → queue (8 items) → record in-person answer → item
resolved, 1 audit entry → dashboard KPIs + Radar → property pre-tour checklist →
search what-if; 0 console errors (fixed a pre-existing $1.20M/$1.2M hydration mismatch),
0px mobile overflow.

| Item | Status | Notes |
|---|---|---|
| Verification log (append-only audit), precedence, conflicts | ✅ | `domain/verification.ts`; listing-agent answers = reported, can conflict with MLS |
| Verification queue (demand-prioritized, stale flag) + record form | ✅ | `/verify`, `components/verify/*` |
| Listing-agent questions (objective, deduped), copy-only | ✅ | never sent automatically |
| Pre-tour checklist (must-haves pass/fail/confirm, sources, export) | ✅ | property page; master example covered by test |
| Opportunity Radar (observed events only, deduped, dismiss/snooze, potential→confirmed) | ✅ | `domain/opportunity.ts`, dashboard |
| Agent dashboard "Today" | ✅ | `/dashboard`; real state only, honest empty states |
| Search flexibility what-if (exact deltas, never mutates) | ✅ | `/search` (apply to draft), saved search (read-only) |
| Matching uses current listing price + verifications everywhere | ✅ | `withListingFacts`, `useEvidenceFn` |
| Comparison 2–4 with requirement rows / unknowns | ✅ | `/compare` top section; differing rows highlighted; unknown never ✓ |
| Change alerts (price into budget, back on market) → email | 🔌 | opt-in per search; deduped per event in alert_deliveries; live activity only |
| Buyer feedback (pass reasons) → suggested soft edits, agent approval | ✅ | `domain/feedback.ts`, workspace Homes tab |
| Household profiles: conflicts, proposed agreement, explicit approval | 🟡 | `domain/household.ts`, workspace Household tab; privacy is UI-level until multi-user tables (Phase 3) |
| Guided client intake (deterministic, property-needs only, recap + approval) | ✅ | `/intake`; optional LLM path ⏳ (no key needed) |
| Verification shared across agents (data-rights permitting) | ⏳ | per-user today |

## Brand & UI design system — status 2026-12-21 (branch `feat/design-system`)

Spec: `Vastu_Ready_Brand_and_UI_Design_Prompt.md`. Details in `docs/DESIGN_SYSTEM.md`.

Implemented (demo mode, browser-tested):
- [x] Semantic colour tokens (light + dark), legacy names aliased; persisted theme toggle with no-flash script; Inter (app) + Manrope (headings/wordmark), self-hosted.
- [x] Typed brand config (name stays "Vastu Ready"; identity marked provisional); provisional monogram + wordmark slot.
- [x] App shell: role-specific sidebar (232px) → rail (68px) → phone top bar + bottom nav (4 + More); collapsible, persisted; Ctrl/⌘K search over pages, clients and homes; inbox bell; agent client-context selector.
- [x] Shared Home-Shopping Workspace (§5A): per-person 1–5 ratings (never averaged), Interested / Shortlist / Pass with reasons + undo, household disagreement flag, tabs (All / Need feedback / Shortlist / Tour requested / Scheduled / Passed-Archived) with real counts, added-by filters, activity vs shared vs listing-date sort, per-home threads with replies, edit/delete own, tour requested ≠ scheduled (agent confirms a real time; cancel/reschedule audited), agent-only private assessment, add by listing or by address (+ reference link, no scraping), duplicate add opens the existing home, Add-to-workspace from Discover and reports.
- [x] In-app inbox/activity with per-person unread, deep links to the exact home, mute per home, email off by default; rating/decision edits don't spam.
- [x] Buyer default landing `/home`; `/workspace`, `/tours` no longer plan-gated (invited buyers are free; RLS guards data).
- [x] Migration 0010 + 50 new RLS/trigger tests (106 DB tests total); live Supabase adapter + action backend for the same UI.
- [x] Dashboard to spec (3 drill-in metrics, 2:1, Opportunity Radar, tours/follow-ups/tasks rail); Discover (quick filters, all-filters drawer, chips, grid/list, evidence buckets, near misses, compare tray); Hot Sheet dense table with day groups; property report sticky nav + requirements table; homepage per §6; Clients table; Tours/Showings grouped by status.
- [x] Shared status primitives (MatchStatus/Summary, EvidenceIndicator, EmptyState, ErrorState, Skeleton, PageHeader, Dialog/Sheet/Drawer with focus trap).
- [x] QA: 21 routes (latest sweep at 320/768/1280; earlier 11 routes at all six widths) × 320/375/768/1024/1280/1440 × light/dark — 0 horizontal overflow, 0 console errors; contrast computed for every token pair (text ≥4.5:1, control borders ≥3:1).

Not done / blocked:
- [ ] Live two-account test of the workspace against a real Supabase (needs keys + migrations 0001–0010).
- [ ] Map view in Discover — no authorized map provider; toggle intentionally absent.
- [ ] Realtime updates — polling on focus + every 60s only; no realtime claimed.
- [x] Opt-in workspace activity email (count + link only, 15-min quiet period, dedupe log — migration 0011, daily cron `/api/cron/workspace-digest`); toggle in live workspaces. Not sent until Supabase + Resend + CRON_SECRET are set; never sent in demo.
- [x] Transactions page (cross-client milestones; entered dates only) and Growth page (public page link + real lead rows; explains when accounts are off).
- [x] Compare: aligned 2–4 columns, sticky labels, facts + requirements, unknowns explicit, highlighted differences; advisor scores collapsed.
- [x] Older screens on the shared page header/controls; Settings has Role + Appearance.
- [x] Orientation studio: responsive canvas, full-screen mode, main-door facing vs property facing vs door zone shown separately with evidence state.

## Completion pass — 2026-12-21 (branch `feat/completion`)
- [x] Builder partner portal `/builders`: plans / lots / lot×plan CSV import with row-level validation (facing only when builder confirms), templates, device + team storage (migration 0012, RLS tests); New construction uses it with source + staleness.
- [x] Property potential checker on reports: evidence-based ideas (already has / idea / needs a professional / unknown), questions to ask, costs only from the user's own ranges.
- [x] Embeddable widget `/embed/<slug>`: lead form + quick search (demo catalog, or live only with `EMBED_LIVE_LISTINGS=true` after licence check); framing limited to the agent's https allowlist (migration 0013); every other page now sends `frame-ancestors 'none'` + `X-Frame-Options: DENY`. Growth page shows snippet + allowlist editor.
- [x] Realtime workspace activity via Supabase Realtime (migration 0014), RLS-filtered, polling fallback; UI says "live" only while subscribed.
- [ ] Live verification of all of the above needs Supabase (migrations 0001–0015) — not yet run.

## Website + app — 2026-12-21 (branch `feat/app`, see docs/MOBILE.md)
- [x] Installable web app: manifest, icons (provisional monogram), offline screen, service worker (no data caching), safe-area aware shell.
- [x] Push notifications: Web Push for site/installed app; FCM for store apps (iOS via APNs). Migration 0015 (own-device RLS, server-only push log). Server decides recipients from the activity log; generic payloads only. Settings → App & notifications.
- [x] Capacitor 9 iOS + Android projects with native icons/splash, back button, notification taps.
- [ ] Owner: app id, Apple/Google developer accounts, Firebase project, VAPID keys, privacy policy/terms, store listings. Store builds not produced here (no Android SDK/Xcode).
- [ ] Push notifications — not configured, not claimed.
- [ ] Final name/logo — owner decision; trademark/domain not cleared.

## Owner actions outstanding

- Merge decision for `feat/billing-mls-alerts` and this branch (no production deploy
  without approval).
- Keys per `docs/SETUP.md`; Doorify/Trestle approval; real plan prices.
