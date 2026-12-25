# Revasa — 10/10 execution tracker

Source of truth for the Dec 24, 2026 production-upgrade brief. Statuses are
evidence-based: **Verified** means an automated test or a local browser check
ran and passed. Nothing here claims a live provider, real-user test or accuracy
figure that hasn't been measured.

Branch: `feat/production-p0` (stacked on `feat/vastu-intelligence` →
`feat/hotsheet-photos` is separate). Not merged, not deployed.

## G0 baseline (Dec 24, 2026, local workspace)

| Command | Result | Time |
|---|---|---|
| `npx tsc --noEmit -p .` | clean | ~4 s |
| `npx eslint src tests` | 0 errors, 0 warnings | ~19 s |
| `npx vitest run` | 50 files, **402 passed**, 0 failed | ~7 s |
| `npm run test:db` (PGlite, migrations 0001–0016) | **145 RLS tests passed**, 0 failed | ~13 s |
| `npx next build` | success | — |
| Browser checks (`/tmp/shots/*.py`, `~/e2e/*.py`, Chrome + Playwright, 1280 and 390 px) | fit, intake, review, trial, trial2, phasea, addhome, vastu, p0, p1, ds (0 console errors), feat — **0 FAILS** | — |

Stack verified: Next.js 16.3 App Router (`src/proxy.ts`), React 19, TypeScript,
Tailwind v4, Supabase SSR/RLS, Stripe, Resend, Vitest, Playwright (local).
Not available here: real Supabase/Stripe/MLS/RentCast/Resend credentials, the
Vercel dashboard, or a second real user — so no staging or live-provider test
has been run.

## Defect register (live audit R-001…R-022)

| ID | Status | Evidence |
|---|---|---|
| R-001 unknown beds/baths counted as 0 | **Fixed · Verified** | `tests/p0-evidence-regressions.test.ts` (R-001); browser `p0.py` ("Beds unknown", no "0 beds") |
| R-002 assessed value used as asking price / budget | **Fixed · Verified** | county lookup now `price: 0`, `assessedValue` separate (`src/domain/money.ts`); tests R-002 ×4; browser: heading "Asking price unknown" + "County assessed value … (a tax figure, not a list price)"; cost panel asks for a scenario price |
| R-003 Vastu 74 at 33% coverage | **Fixed · Verified** | insufficient-evidence gate (vastu branch) + test; browser: Vastu tile "Not enough data yet" |
| R-004 unknown rooms given neutral scores | **Fixed · Verified** | unknown categories not counted, never concerns; test |
| R-005 water "not noted" = favorable | **Fixed · Verified** | unknown stays unknown, wording changed; test + browser |
| R-006 Value 82 with no comps | **Fixed · Verified** | `valueScore` null without source-backed comps on report, cards, compare, AI summary; test + browser ("No comparable sales") |
| R-007 Correctability 100 / Easy fix with unknowns | **Fixed · Verified** | `correctabilityScore` null unless known conflicts and enough evidence; report says "Not assessed" / "No assessed conflict"; test + browser |
| R-008 footprint estimate shown as entrance | **Fixed · Verified** | door bearing empty, estimate in `frontageEstimate`; header reads "Front likely Northwest (estimate)"; an estimated facing never triggers a dealbreaker (now "Facing (needs confirming)"); test + browser |
| R-009 confirm tool pre-confirms north/zone | **Fixed · Verified** | studio never pre-ticks north or treats the estimate as the door; confirm disabled with reason; inferred zone never carried; keyboard bearing input; `tests/orientation-preview.test.tsx` + browser |
| R-010 stage "—" in Clients vs "Lead" in Pipeline | **Reproduced → Fixed · Verified** | `clientStage()` single source; test; browser Clients shows "Lead" |
| R-011 client message labelled "You" | **Reproduced (agent's buyer preview) → Fixed · Verified** | `useYouLabel` — "You" only for the signed-in viewer; browser: no "You:" in preview |
| R-012 review 3 vs All 2 vs Passed 1 | **Reproduced → Fixed · Verified** | tab renamed "Active homes"; review uses same scope; test + browser |
| R-013 tour preference 3:44 AM | **Not reproduced on current source** | seed is Saturday 10:00 local; regression test added. Live main has the same seed — origin of 3:44 AM still unknown |
| R-014 "Mark shown (5)" with 4 cards | **Reproduced → Fixed · Verified** | counted events, not listings; now "Mark 4 shown listings reviewed", confirm states listings + activities, undo states count; browser |
| R-015 sample times regenerate on refresh | **Reproduced → Fixed · Verified** | demo history anchored once per trial (`src/lib/demo-anchor.ts`), reset only on new trial; test + browser (times identical after reload) |
| R-016 collaboration browser-local only | Open — **needs Supabase keys** | live workspace, invites and RLS exist in code (145 RLS tests); no staging project to run two real accounts |
| R-017 Growth blocked by accounts | Open — needs Supabase | — |
| R-018 pricing differs from brief catalog | **Owner decision: keep current pricing** (Starter $79 / Pro $149 / graduated Brokerage). Brief catalog not built |
| R-019 integrations all Off | Open — needs credentials | status panel exists; nothing activated |
| R-020 tutorial dominates first viewport | **Fixed · Verified** | compact sample-tour bar (90 px) + metrics above "Next up"; agent sidebar 15 → 11 items (Workspace / Real estate / Business) with section tabs so Pipeline, Contacts, Saved searches, Compare, Verify, New construction stay one click away (`crm.py` asserts ≤11) |
| R-021 adaptive interview | **Partly fixed · Verified** | "Describe it" in the interview: deterministic parser (not AI) previews answers, asks about ambiguous "downstairs", fills only after "Fill in the questions"; brief's example parses (Cary/Apex, ≤$850k, 3-car, E/NE required, no private pool, 48h); `p2.py` + unit tests. Model-based extraction needs an AI key |
| R-022 CRM depth | **Partly fixed · Verified** | `/contacts`: smart lists, filters, bulk stage/tag/export/delete, duplicate guard + merge preview, per-channel consent, timeline, CSV import with row errors, template follow-up drafts; `tests/contacts.test.ts` (16) + `crm.py`. Not built: lead routing, automations, FUB/Lofty sync (needs their API access) |

## Round 2 (Dec 24, 21:35–23:00 ET)

Live vs development: live = `main` **2a7542a** (Revasa rename). Verified in the cloud browser — the live Hot
Sheet still shows the old "Mark shown as reviewed (N)" label. None of `feat/hotsheet-photos`,
`feat/vastu-intelligence` or `feat/production-p0` is merged, which is why the live review shows no upgrades.

Added this round: nav regroup + section tabs; Contacts CRM; describe-it interview; parser fixes; Hot Sheet
plain-language filter; dashboard says the briefing is computed without AI; inline links underlined (WCAG
link-in-text-block). Accessibility: axe-core WCAG 2 A/AA on 18 routes × light/dark → **0 violations**
(automated rules only; no screen-reader session yet).

Results: 423 vitest, 145 RLS, eslint clean, build ok; browser scripts fit, intake, review, trial, trial2,
phasea, addhome, vastu, p0, p1, p2, crm, ds (0 console errors), feat → **0 FAILS**.

## Feature inventory (current source)

States: **V** implemented and verified locally · **D** demo-only · **U** implemented, unverified · **C** awaiting configuration/approval · **M** missing.

| Area | State | Notes |
|---|---|---|
| Evidence model (`Evidence<T>`, `propertyEvidence`) | V | tri-state facts used by criteria/match/pre-tour |
| Criteria + match (confirmed / potential / fail) | V | `src/domain/criteria.ts`, `match.ts` |
| Report scores (personal, value, Vastu, correctability) | V | evidence-gated as of this branch |
| Money facts (asking vs assessed) | V | `src/domain/money.ts`; appraisal/closed price not modelled yet |
| GIS lookup (Wake parcels + national footprints) | V (fixtures) | real Wake fixtures in tests; no live call from this workspace |
| Bearing/frontage geometry, plan transforms, room-zone overlap | V | unit tests (vastu branch) |
| Vastu rule pack | D | status "draft", not practitioner-reviewed → always Provisional |
| Orientation studio confirm flow | V | |
| Hot Sheet (dates, tabs, review state, photos branch) | V (demo) / C (live MLS) | |
| Shared workspace (demo) | V | live mode needs Supabase |
| Auth, orgs, invites, RLS | U / C | schema + 145 RLS tests; no staging run |
| Stripe checkout/webhook | U / C | test-mode keys not provided |
| Email (Resend) | C | |
| CRM pipeline, tasks, contact log | V (demo) | |
| Contacts, smart lists, CSV import, merge, consent, drafts | V | local + account sync seam |
| Lead routing, automations, AI copilot (model-backed) | M | AI needs a provider key and spend approval |
| Brokerage command center | M | seat model exists in migrations |

## Launch gates

| Gate | Status |
|---|---|
| G0 Baseline | **Pass** (above) |
| G1 Data correctness | **Pass for R-001…R-009 on synthetic fixtures**; full fact model (Fact<T> with stale/not-applicable, appraisal/closed price) not complete |
| G2 GIS/Vastu | **Blocked** — no practitioner-reviewed rule pack; no surveyed ground-truth set; geometry unit tests pass |
| G3 Auth/security | **Blocked** — needs a Supabase staging project for two-account tests |
| G4 MLS | **Blocked** — no approved feed |
| G5 Buyer | Partial (demo flows verified); real two-account collaboration blocked by G3 |
| G6 CRM | Partial — contacts/import/dedupe/smart lists/consent verified locally; routing, automations, provider sync not built |
| G7 Billing | **Blocked** — Stripe test keys |
| G8 UI | Partial — key routes at 1280/390, axe 0 violations light+dark on 18 routes, no console errors; tablet widths and a screen-reader pass not done |
| G9 Operational | Not started |
| G10 Pilot | Not started (needs owner approval) |

## Owner actions needed

1. Supabase staging project (URL, anon and service keys in Vercel env vars, never in chat) → unblocks R-016, R-017, G3, G5.
2. Stripe test-mode keys and price IDs → G7.
3. MLS feed approval (Doorify: datafeeds@doorifymls.com) → G4.
4. Vastu practitioner review of the rule pack → G2.
5. Approval to merge `feat/hotsheet-photos`, `feat/vastu-intelligence`, `feat/production-p0`.

## Next coding slices

1. Buyer shell simplification and porcelain/jade palette.
2. Fact model completion: stale / not-applicable states, appraisal and closed price, verified-zero handling for counts.
3. Hot Sheet criteria drawer + natural-language filter on the shared criteria registry.
4. CRM: contacts as records, smart lists, CSV import with row errors.

## Rollback

Each slice is a separate commit on `feat/production-p0`; nothing is merged.
Reverting a commit restores the previous behaviour. No migrations were added in
this slice.
