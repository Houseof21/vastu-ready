/**
 * Property potential checker (master prompt P3). Ideas come only from this home's
 * evidence; each says whether it's already present, a concept, something that needs
 * a professional's assessment, or unknown. Nothing here asserts a legal bedroom,
 * structural feasibility, permits/zoning or financial return, and no cost appears
 * unless the user enters their own range.
 */
import type { Evidence, EvidenceMap, FieldKey } from "./evidence";

export type IdeaStatus = "present" | "concept" | "needs_pro" | "unknown";
export const IDEA_STATUS_LABEL: Record<IdeaStatus, string> = {
  present: "Already has it",
  concept: "Idea to explore",
  needs_pro: "Possible — needs a professional's assessment",
  unknown: "Can't tell from the information available",
};
export type Idea = { id: string; title: string; status: IdeaStatus; why: string; basedOn: FieldKey[]; ask?: string };

const known = (e?: Evidence<unknown>) => !!e && e.value != null && (e.state === "confirmed" || e.state === "reported");
const val = <T,>(m: EvidenceMap, k: FieldKey) => (known(m[k] as Evidence<unknown>) ? ((m[k] as Evidence<T>).value as T) : null);

export function renovationIdeas(m: EvidenceMap, nowYear: number): Idea[] {
  const out: Idea[] = [];
  const office = val<boolean>(m, "officeMain");
  const bm = val<number>(m, "bedroomsMain");
  const primary = val<string>(m, "primaryLevel");
  const fullBathMain = val<boolean>(m, "fullBathMain");
  const basement = val<boolean>(m, "basement");
  const garage = val<number>(m, "garageSpaces");
  const year = val<number>(m, "yearBuilt");
  const sqft = val<number>(m, "sqft");
  const stepFree = val<boolean>(m, "stepFreeEntry");

  // Main-level office
  if (office === true) out.push({ id: "office", title: "Main-level office", status: "present", why: "Listing details report an office or study on the main level.", basedOn: ["officeMain"] });
  else if (bm != null) {
    const spare = bm - (primary === "main" ? 1 : 0);
    out.push(
      spare >= 1
        ? { id: "office", title: "Main-level office", status: "concept", why: `There ${spare === 1 ? "is" : "are"} ${spare} main-level bedroom${spare === 1 ? "" : "s"} besides any primary suite that could be used as an office without construction.`, basedOn: ["bedroomsMain", "primaryLevel"] }
        : { id: "office", title: "Main-level office", status: "needs_pro", why: "No spare main-level bedroom is reported; creating an office would mean reworking space.", basedOn: ["bedroomsMain", "primaryLevel"] },
    );
  } else out.push({ id: "office", title: "Main-level office", status: "unknown", why: "Bedrooms by level aren't known yet.", basedOn: ["bedroomsMain"], ask: "How many bedrooms are on the main level?" });

  // Guest suite on main
  if (bm != null && fullBathMain != null) {
    const guest = bm - (primary === "main" ? 1 : 0) >= 1;
    out.push(
      guest && fullBathMain
        ? { id: "guest", title: "Main-level guest suite", status: "present", why: "A main-level bedroom and a main-level full bath are both reported.", basedOn: ["bedroomsMain", "fullBathMain"] }
        : guest
          ? { id: "guest", title: "Main-level guest suite", status: "needs_pro", why: "There's a main-level bedroom but no main-level full bath; adding one needs plumbing assessment.", basedOn: ["bedroomsMain", "fullBathMain"] }
          : { id: "guest", title: "Main-level guest suite", status: "needs_pro", why: "No spare main-level bedroom is reported.", basedOn: ["bedroomsMain"] },
    );
  } else out.push({ id: "guest", title: "Main-level guest suite", status: "unknown", why: "Main-level bedrooms or full bath aren't confirmed.", basedOn: ["bedroomsMain", "fullBathMain"], ask: "Is there a full bathroom on the main level?" });

  // Basement
  if (basement === true) out.push({ id: "basement", title: "Finish or repurpose the basement", status: "needs_pro", why: "A basement is reported. Whether it can be finished depends on ceiling height, egress, moisture and permits.", basedOn: ["basement"] });
  else if (basement == null) out.push({ id: "basement", title: "Finish or repurpose the basement", status: "unknown", why: "Whether there's a basement isn't confirmed.", basedOn: ["basement"] });

  // Garage
  if (garage != null && garage >= 3) out.push({ id: "garage", title: "Convert one garage bay (gym, workshop, storage)", status: "needs_pro", why: `${garage} garage spaces are reported. Conversion usually needs permits and may be limited by HOA rules.`, basedOn: ["garageSpaces"] });

  // Kitchen & baths
  if (year != null) {
    const age = nowYear - year;
    if (age >= 20) out.push({ id: "kitchen", title: "Kitchen and bath updates", status: "concept", why: `Built in ${year} (${age} years ago); finishes may be original. Check condition at the showing.`, basedOn: ["yearBuilt"] });
  } else out.push({ id: "kitchen", title: "Kitchen and bath updates", status: "unknown", why: "Year built isn't known.", basedOn: ["yearBuilt"] });

  // Spice / second kitchen
  if (sqft != null && sqft >= 3000) out.push({ id: "spice", title: "Spice or prep kitchen", status: "needs_pro", why: `At ${sqft.toLocaleString("en-US")} sq ft there may be room next to the kitchen; venting and plumbing need assessment.`, basedOn: ["sqft"] });

  // Accessibility
  if (stepFree === false) out.push({ id: "access", title: "Step-free entrance", status: "needs_pro", why: "The entrance is reported to have steps; a ramp or regraded path needs site assessment.", basedOn: ["stepFreeEntry"] });
  else if (stepFree == null) out.push({ id: "access", title: "Step-free entrance", status: "unknown", why: "Whether the entrance is step-free isn't confirmed.", basedOn: ["stepFreeEntry"], ask: "Is there a step-free way into the home?" });

  return out;
}

export type CostRange = { low: number; high: number };
/** Totals only the user's own ranges; ideas without a range are counted as unknown. */
export function totalUserCosts(costs: Record<string, CostRange | undefined>, ideaIds: string[]): { low: number; high: number; unknown: number } {
  let low = 0, high = 0, unknown = 0;
  for (const id of ideaIds) {
    const c = costs[id];
    if (c && Number.isFinite(c.low) && Number.isFinite(c.high) && c.low >= 0 && c.high >= c.low) {
      low += c.low;
      high += c.high;
    } else unknown++;
  }
  return { low, high, unknown };
}
