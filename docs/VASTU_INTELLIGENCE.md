# Vastu intelligence — evidence, geometry and honest scoring

Status: branch `feat/vastu-intelligence` (Dec 24, 2026). Pure logic lives in `src/domain/geo`, `src/domain/plan`,
`src/domain/vastu`; GIS wiring in `src/providers/gis`. Everything below is unit-tested.

## What a Vastu result is (and isn't)
- An **alignment within one named, versioned rule pack** — not a universal, objective or certified Vastu score,
  and not a prediction of outcomes.
- Current pack: `vastu-ready-balanced` v1.0, status **draft**, `reviewedBy: null`. These are the original in-house
  tables, kept unchanged as an auditable version. **No Vastu practitioner has reviewed them.** Until one does (owner
  action), every score is labelled **Provisional**.

## Scoring (`src/domain/vastu/assessment.ts`)
- `alignment = 100 × Σ(weight × credit) / Σ(weight evaluated)` over known factors only.
- `coverage = Σ(weight evaluated) / Σ(weight applicable)`; partially known categories count proportionally
  (e.g. 2 of 3 lot facts).
- `confidence` = share of evaluated weight resting on confirmed evidence (high ≥ 80% confirmed and ≥ 80% coverage;
  medium ≥ 60% confirmed+estimated and ≥ 60% coverage; otherwise low). Kept separate from alignment.
- **Unknown factors earn no credit** (the previous engine gave them ~70) and no invented failure; they're shown as
  "Not known yet · not counted" and are never listed as correctable concerns.
- **Insufficient evidence** (no score shown) when coverage < `minCoverage` (0.5, versioned with the pack) or a
  critical input is unknown (the home's facing/entrance). The overall match then redistributes the Vastu weight
  instead of counting it as a low score.
- Release states: `research_only | draft | practitioner_review | validated | enabled | retired`. Only
  `validated`/`enabled` with a named reviewer removes the Provisional label.

## True-north bearings (`src/domain/geo/bearing.ts`)
- Degrees clockwise from **true** north in [0, 360). Facing/entrance = outward (walking out the door).
- Lat/lng → great-circle initial bearing (never planar degree angles).
- Projected grids → true north with grid convergence (Lambert conic, e.g. NC State Plane γ ≈ +0.21° in Raleigh,
  ≈ −2.9° in far-west NC). Web Mercator (national footprints) has γ = 0.
- Magnetic readings convert only with an explicit declination **and** its source.
- 8 or 16 sectors, half-open `[c − w/2, c + w/2)` (22.5° is NE). A bearing ± uncertainty is **confirmed** in a sector
  only when the whole interval is inside it; otherwise ambiguous with every candidate listed.

## Frontage vs entrance (`src/domain/geo/facade.ts`, `src/providers/gis/frontage.ts`)
- Façades come from the footprint's own walls (outward normals clustered by direction, weighted by length), so
  L-shaped, rotated and irregular homes work; digitizing noise is simplified with an explicit tolerance.
- Frontage candidates are ranked against **each** nearby street (weighted by distance), plus optional driveway and a
  person's marked front wall. Corner lots, competing façades, square footprints and missing street evidence are
  flagged and returned as **ambiguous/unknown**, never forced into one answer.
- **Frontage is not the door.** The GIS pipeline now stores `frontageEstimate` + `frontageCandidates`; the main door
  (`entranceFacing`) stays unknown until door evidence or a person confirms it.
- Validated against three real Raleigh homes in `src/providers/gis/__fixtures__/wake-samples.json`: the known facing
  is the top candidate for all three; 2528 Wake Dr (two streets within reach) is correctly reported as ambiguous.

## Floor plans (`src/domain/plan/transform.ts`, `zones.ts`)
- Image coordinates are y-down; nothing assumes screen-up is north.
- Alignment from a legible north arrow (handedness unverified until confirmed), a manual rotation, or ≥ 2 matched
  control points (similarity fit; ≥ 3 points also detect mirroring and give an RMS residual and rotational
  uncertainty; a bad landmark → `high_residual`, status uncertain). Scale only when coordinates are measured.
- A north arrow that disagrees with landmarks is reported as a conflict.
- Room zones are **area shares** (polygon clipping against 8/16 wedges plus an optional central zone). A room is "in"
  a zone only with ≥ 60% of its area there; otherwise it **spans** zones. Method parameters are explicit and
  unvalidated. No alignment → no zones (layout facts still usable for non-directional criteria).
- `derivedKey(transform, geometry, packVersion)` changes whenever any input changes, so stored results can be
  invalidated.

## Not done yet / needs owner action
- **Practitioner review** of the rule pack (and of the zone method parameters) — required before any
  non-provisional score.
- **Polygon editing UI** in the room-zone studio (the engine supports polygons; the studio still places room points),
  plan upload/OCR, map overlay with control-point picking.
- **Real pilot validation set** (consented homes with surveyed orientation and room annotations) to measure bearing
  error and sector agreement — no accuracy figures are claimed until then.
- Additional county GIS adapters beyond Wake; licensed aerial imagery; terrain.
- Feng Shui and other packs stay unavailable (research only) until sourced and reviewed.
