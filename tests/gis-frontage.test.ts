import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { assessFrontage } from "@/providers/gis/frontage";
import { NC_STATE_PLANE, gridConvergence, sectorOf } from "@/domain/geo/bearing";
import type { Pt, Ring } from "@/providers/gis/geometry";

const samples = JSON.parse(
  readFileSync(fileURLToPath(new URL("../src/providers/gis/__fixtures__/wake-samples.json", import.meta.url)), "utf8"),
) as { streets: { name: string; paths: Pt[][] }[]; homes: { address: string; expectedFacingCardinal: string; parcelRing: Ring; footprintRing: Ring }[] };

const RALEIGH_CONV = gridConvergence(NC_STATE_PLANE, -78.66);
const ADJ: Record<string, string[]> = { N: ["NW", "N", "NE"], NE: ["N", "NE", "E"], E: ["NE", "E", "SE"], SE: ["E", "SE", "S"], S: ["SE", "S", "SW"], SW: ["S", "SW", "W"], W: ["SW", "W", "NW"], NW: ["W", "NW", "N"] };

describe("frontage on real Raleigh homes (Wake GIS fixtures)", () => {
  for (const h of samples.homes) {
    it(`${h.address}: the top frontage candidate faces ${h.expectedFacingCardinal} (or a neighbour sector)`, () => {
      const r = assessFrontage({ footprint: h.footprintRing, streets: samples.streets, convergenceDeg: RALEIGH_CONV });
      expect(r.evidenceKind).toBe("street_centerlines");
      expect(r.candidates.length).toBeGreaterThan(0);
      // the known facing is the top candidate; a corner lot may still be reported as ambiguous
      expect(ADJ[h.expectedFacingCardinal]).toContain(sectorOf(r.candidates[0]!.bearing));
      if (r.flags.includes("corner_lot")) expect(r.status).toBe("ambiguous");
      if (r.status === "estimated") {
        expect(r.trueBearing).not.toBeNull();
        expect(r.uncertaintyDeg).toBeGreaterThan(0);
        // a confirmed sector only when the whole ± band fits inside it
        if (r.sector.status === "confirmed") expect(r.sector.sector).toBe(sectorOf(r.trueBearing!));
      } else {
        expect(r.trueBearing).toBeNull();
      }
    });
  }
  it("never claims an entrance: the result has no door direction", () => {
    const h = samples.homes[0]!;
    const r = assessFrontage({ footprint: h.footprintRing, streets: samples.streets, convergenceDeg: RALEIGH_CONV });
    expect(Object.keys(r)).not.toContain("entrance");
  });
  it("applies grid convergence (true = grid + γ)", () => {
    const h = samples.homes[2]!;
    const a = assessFrontage({ footprint: h.footprintRing, streets: samples.streets, convergenceDeg: 0 });
    const b = assessFrontage({ footprint: h.footprintRing, streets: samples.streets, convergenceDeg: 1 });
    expect(((b.candidates[0]!.bearing - a.candidates[0]!.bearing + 360) % 360)).toBeCloseTo(1, 6);
  });
  it("with no street in reach, a geocode-point hint is weaker evidence with a wider band", () => {
    const h = samples.homes[0]!;
    const c: Pt = h.footprintRing.reduce<Pt>((s, p) => [s[0] + p[0] / h.footprintRing.length, s[1] + p[1] / h.footprintRing.length], [0, 0]);
    const withStreets = assessFrontage({ footprint: h.footprintRing, streets: samples.streets, convergenceDeg: RALEIGH_CONV });
    const near = samples.streets[0]!.paths[0]![0]!;
    const weak = assessFrontage({ footprint: h.footprintRing, streets: [], fallbackToward: { point: [c[0] + (near[0] - c[0]) * 0.1, c[1] + (near[1] - c[1]) * 0.1], kind: "geocode_point" }, convergenceDeg: RALEIGH_CONV });
    expect(weak.evidenceKind).toBe("geocode_point");
    if (withStreets.uncertaintyDeg != null && weak.uncertaintyDeg != null) expect(weak.uncertaintyDeg).toBeGreaterThan(withStreets.uncertaintyDeg - 0.001);
  });
  it("no streets and no hint → unknown, not a guess from the longest wall", () => {
    const h = samples.homes[0]!;
    const r = assessFrontage({ footprint: h.footprintRing, streets: [], convergenceDeg: RALEIGH_CONV });
    expect(r.status).not.toBe("estimated");
    expect(r.trueBearing).toBeNull();
    expect(r.evidenceKind).toBe("none");
  });
});
