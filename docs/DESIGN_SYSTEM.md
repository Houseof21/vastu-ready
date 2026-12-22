# Vastu Ready — Design system

Architectural minimalism: warm porcelain canvas, ink green, jade action, hairline
dividers, restrained radii. Source of truth for the code: `src/app/globals.css`
(tokens), `src/config/brand.ts` (brand), `src/components/ui/*` and
`src/components/shell/*` (primitives and shell).

## Brand
- Working name **Vastu Ready**. Candidate names are not approved; change
  `src/config/brand.ts` only — never routes, database names or billing objects.
- `identityStatus: "provisional"`. The mark is a typographic monogram tile
  (`BrandMark`) plus a Manrope wordmark (`Wordmark`). Replace in one place when an
  approved logo exists.

## Colour
Semantic CSS variables (`--vr-*`) with light and dark values, exposed to Tailwind
as `canvas, surface, surface-2, elevated, ink, ink-2, muted, line, line-2,
line-strong, brand, action, action-hover, on-action, selected, selected-text,
confirmed(-soft), estimated(-soft), review(-soft), fail(-soft), unknown(-soft)`.
Older names (`forest, sage, caution, concern, info, strong, good, gold`) are aliases.
No raw hex in components except data visualisation.

Measured contrast (WCAG): body text ≥ 5.0:1 in both themes; every status label on its
surface ≥ 5.5:1; button text 5.0:1 (light) / 9.0:1 (dark); interactive borders
(`line-strong`) 3.4:1 (light) / 4.1:1 (dark).

Theme: light, dark or system, stored in `localStorage["vr-theme"]`, applied by an
inline head script before paint (`components/shell/theme-script.ts`).

## Status vocabulary
Match status and evidence status are different things:
- Match: **Confirmed match**, **Needs verification**, **Not a match** (`MatchStatus`).
- Evidence: **Verified**, **Reported**, **Estimated**, **Conflicting**, **Unknown**
  (`EvidenceIndicator`, e.g. "Facing estimated").
- Tours: **Tour requested** / **Agent suggests a tour** (not booked) vs **Scheduled**.
Every status has an icon and text; never colour alone.

## Type and spacing
Inter for app text and numbers (tabular), Manrope for headings and the wordmark.
Page title 28–32px/600, section 18–20px, body 15px, metadata 12–13px. No all-caps
labels. Spacing on the 4/8 scale. Radius: 8px controls, 12px panels, 16px dialogs,
pills only for chips and status. Controls are 44px tall on phones (36–40px desktop).

## Layout
- ≥1280px: sidebar 232px (collapsible to a 68px rail, remembered), 64px top bar.
- 768–1279px: rail.
- <768px: top bar + bottom nav (4 destinations + More sheet).
- Agent nav: Dashboard, Discover, Hot Sheet, Clients, Saved searches, Inbox ·
  Intelligence, Verify, Showings, New construction · Pipeline, Tasks, Team & settings.
- Buyer nav: My workspace (default), Discover, Tours, Activity, Saved homes, Saved
  searches · Analyze, Compare, Preferences, Settings.

## Shared workspace rules (spec §5A)
Implemented in `src/domain/shared-workspace.ts` (pure, tested) and
`supabase/migrations/0010_shared_workspace.sql` (RLS + triggers):
ratings and decisions per person and never aggregated; pass is personal and undoable;
only the agent archives or schedules; scheduling needs a real date/time; every tour
change is audited; duplicate adds open the existing home; external links are stored
as references only; events carry ids, not message text; read state is per person;
agent private assessments never reach the buyer.

## Primitives
`AppShell`, `PageHeader`, `Button`, `Dialog` (dialog/sheet/drawer, focus-trapped),
`MatchStatus`, `MatchSummary`, `EvidenceIndicator`, `DataFreshnessLabel`,
`EmptyState`, `ErrorState`, `Skeleton`, `Initials`, `RatingInput`, `ThemeToggle`,
`AddToWorkspaceButton`, `RequirementsTable`.

## QA routine
`/home/claude/e2e/ds.py` (Playwright) walks the buyer↔agent scenario in demo mode and
sweeps routes at 320/375/768/1024/1280/1440 in light and dark, failing on horizontal
overflow or console errors.
