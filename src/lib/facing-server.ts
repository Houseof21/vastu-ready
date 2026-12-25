import { getAdminSupabase } from "@/lib/supabase/admin";
import { deriveOrientationFromAddress } from "@/providers/gis/orientation-from-gis";
import { decideFacing, prioritizeFacingJobs, type FacingJob } from "@/domain/facing-pipeline";
import { propertyEvidence } from "@/domain/evidence";
import { criteriaOf, activeRules } from "@/domain/criteria";
import { evaluateMatch } from "@/domain/match";
import type { Property } from "@/domain/property";
import type { ListingRecord } from "@/domain/activity";
import type { SavedSearch } from "@/domain/search";

/**
 * Server-only batch: estimate facing for live listings that lack it, highest
 * client demand first. Bounded per run (public GIS services; no per-page-load GIS),
 * cached with a 7-day retry back-off, never overwrites confirmed/reported facing.
 */
export async function runFacingBatch(limit = 20, now = Date.now()): Promise<{ ok: boolean; message: string; analyzed: number }> {
  const admin = getAdminSupabase();
  if (!admin) return { ok: false, message: "Supabase service role not configured.", analyzed: 0 };

  const [{ data: recs, error }, { data: tried }, { data: states }] = await Promise.all([
    admin.from("listing_records").select("key,record,property").gte("last_observed_at", new Date(now - 30 * 86_400_000).toISOString()).limit(2000),
    admin.from("facing_estimates").select("listing_key,attempted_at"),
    admin.from("user_state").select("state"),
  ]);
  if (error) return { ok: false, message: error.message, analyzed: 0 };

  // Profiles that actually use a facing rule.
  const profiles = ((states ?? []) as { state: { savedSearches?: SavedSearch[] } }[])
    .flatMap((s) => s.state?.savedSearches ?? [])
    .map((s) => criteriaOf(s))
    .filter((c) => activeRules(c).some((r) => r.field === "facing"));
  const lastTry = new Map(((tried ?? []) as { listing_key: string; attempted_at: string }[]).map((t) => [t.listing_key, Date.parse(t.attempted_at)]));

  const rows = (recs ?? []) as { key: string; record: ListingRecord; property: Property | null }[];
  const jobs: FacingJob[] = rows
    .filter((r) => r.property)
    .map((r) => {
      const ev = propertyEvidence(r.property!);
      const demand = profiles.filter((c) => {
        const m = evaluateMatch(c, ev, { now, listedAt: r.record.listedAt.value });
        return m.bucket !== "fail" && m.unresolved.some((u) => u.field === "facing");
      }).length;
      return {
        listingKey: r.key,
        address: `${r.record.address}`,
        facingState: ev.facing.state,
        demand,
        listedAt: r.record.listedAt.value,
        lastAttemptAt: lastTry.get(r.key) ?? null,
      };
    });

  const queue = prioritizeFacingJobs(jobs, now, limit);
  let analyzed = 0;
  for (const job of queue) {
    const row = rows.find((r) => r.key === job.listingKey)!;
    try {
      const g = await deriveOrientationFromAddress(job.address);
      // building facing comes from the frontage estimate; the door direction is separate
      const est = g.orientation?.frontageEstimate ?? g.orientation?.entranceFacing;
      const decision = decideFacing({
        bearingDeg: est?.bearingDeg ?? null,
        cardinal: est?.cardinal ?? null,
        uncertaintyDeg: est?.uncertaintyDeg ?? 90,
        roadPosition: g.derived?.roadPosition ?? null,
        needsConfirmation: g.orientation?.needsConfirmation ?? [],
        elongation: g.derived?.elongation ?? null,
        coverage: g.coverage ?? "national",
        observedAt: now,
      });
      await admin.from("facing_estimates").upsert(
        {
          listing_key: job.listingKey,
          evidence: decision.evidence,
          candidates: decision.candidates,
          ambiguous: decision.ambiguous,
          reasons: decision.reasons,
          coverage: g.coverage ?? null,
          attempted_at: new Date(now).toISOString(),
          status: g.ok ? "done" : "failed",
        },
        { onConflict: "listing_key" },
      );
      // Attach as estimate evidence (only when facing isn't already confirmed/reported).
      const prop = row.property!;
      const cur = propertyEvidence(prop).facing.state;
      if (g.ok && cur !== "confirmed" && cur !== "reported") {
        await admin
          .from("listing_records")
          .update({ property: { ...prop, details: { ...(prop.details ?? {}), facing: decision.evidence } } })
          .eq("key", job.listingKey);
      }
      analyzed++;
    } catch (e) {
      await admin.from("facing_estimates").upsert(
        { listing_key: job.listingKey, evidence: { value: null, state: "unknown", source: "unknown", observedAt: now }, attempted_at: new Date(now).toISOString(), status: "failed", reasons: [(e as Error).message.slice(0, 200)] },
        { onConflict: "listing_key" },
      );
    }
  }
  return { ok: true, message: `Analyzed ${analyzed} of ${queue.length} queued listing(s).`, analyzed };
}
