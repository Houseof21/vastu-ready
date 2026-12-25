import type { Cardinal8 } from "./types";
import type { CriterionRule, SearchCriteria } from "./criteria";
import { emptyCriteria } from "./criteria";

/**
 * Deterministic natural-language → criteria parser (no AI key required).
 *
 * Converts plain text into PROPOSED rules shown as editable chips. Anything
 * ambiguous becomes a clarification question instead of a silent assumption
 * (e.g. "downstairs" in a home with a basement; "no pool" private vs community).
 * Input is treated purely as data — it can only produce whitelisted rules.
 */

export type Clarification = {
  id: string;
  question: string;
  options: { label: string; apply: CriterionRule[] }[];
};

export type ParseResult = {
  criteria: SearchCriteria;
  clarifications: Clarification[];
  /** Phrases we recognized (for transparency). */
  recognized: string[];
  /** Phrases we could not model — shown as "manual check" notes, never filtered on. */
  unsupported: string[];
};

const DIRS: Record<string, Cardinal8> = {
  north: "N", south: "S", east: "E", west: "W",
  northeast: "NE", "north-east": "NE", "north east": "NE",
  northwest: "NW", "north-west": "NW", "north west": "NW",
  southeast: "SE", "south-east": "SE", "south east": "SE",
  southwest: "SW", "south-west": "SW", "south west": "SW",
  n: "N", s: "S", e: "E", w: "W", ne: "NE", nw: "NW", se: "SE", sw: "SW",
};

const DIR_WORD = "(?:(?:north|south)[- ]?(?:east|west)|north|south|east|west|ne|nw|se|sw|n|s|e|w)";
const DIR_LIST = `(${DIR_WORD}(?:\\s*(?:,|or|\\/|and)\\s*${DIR_WORD})*)`;

const TRIANGLE_CITIES = [
  "Raleigh", "Cary", "Apex", "Morrisville", "Durham", "Chapel Hill", "Holly Springs",
  "Wake Forest", "Garner", "Fuquay-Varina", "Knightdale", "Rolesville", "Wendell", "Clayton",
];

const NUM_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1, another: 1 };

function money(raw: string, unit?: string): number | null {
  const n = Number(raw.replace(/[,$\s]/g, ""));
  if (!Number.isFinite(n)) return null;
  const u = (unit ?? "").toLowerCase();
  if (u === "k") return Math.round(n * 1_000);
  if (u === "m" || u === "mm" || u.startsWith("mil")) return Math.round(n * 1_000_000);
  return Math.round(n);
}

const toNum = (s: string) => (NUM_WORDS[s.toLowerCase()] ?? Number(s));

export function parseSearchText(input: string, nowIds = "nl"): ParseResult {
  const text = input.slice(0, 600); // bound input
  const t = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  const c = emptyCriteria();
  const recognized: string[] = [];
  const clarifications: Clarification[] = [];
  const unsupported: string[] = [];
  let n = 0;
  const id = (f: string) => `${nowIds}-${f}-${n++}`;
  const push = (r: Omit<CriterionRule, "id">, phrase: string) => {
    c.rules.push({ ...r, id: id(r.field) });
    recognized.push(phrase);
  };

  // Price
  const under = t.match(/(?:under|below|less than|max(?:imum)?|up to|<=?)\s*\$?\s*([\d.,]+)\s*(k|m|mm|million)?\b/);
  if (under) {
    const v = money(under[1], under[2]);
    if (v && v > 1000) push({ field: "price", mode: "required", test: { kind: "range", max: v } }, under[0].trim());
  }
  const over = t.match(/(?:over|above|at least|min(?:imum)?|from)\s*\$\s*([\d.,]+)\s*(k|m|mm|million)?\b/);
  if (over) {
    const v = money(over[1], over[2]);
    if (v && v > 1000) push({ field: "price", mode: "required", test: { kind: "range", min: v } }, over[0].trim());
  }

  // Cities (OR)
  const cities = TRIANGLE_CITIES.filter((city) => t.includes(` ${city.toLowerCase()} `) || t.includes(` ${city.toLowerCase()},`));
  if (cities.length) push({ field: "city", mode: "required", test: { kind: "oneOf", values: cities } }, `in ${cities.join(" or ")}`);

  // Facing (OR) — "east or north facing", "north-facing", "facing east or NE", "east or NE required".
  // Facing is a plain physical preference: it never switches Vastu on by itself.
  const facingMatch =
    t.match(new RegExp(`\\b${DIR_LIST}[- ]facing(?:\\s+(required|preferred|ideally|only))?`)) ??
    t.match(new RegExp(`\\bfacing\\s+${DIR_LIST}(?:\\s+(required|preferred|ideally|only))?`)) ??
    t.match(new RegExp(`\\b${DIR_LIST}\\s+(required|preferred|only)\\b`));
  if (facingMatch) {
    const dirs = [...new Set(
      facingMatch[1].split(/\s*(?:,|\/|\bor\b|\band\b)\s*/).map((d) => DIRS[d.trim()]).filter((d): d is Cardinal8 => !!d),
    )];
    if (dirs.length) {
      const mode = facingMatch[2] === "preferred" || facingMatch[2] === "ideally" ? "preferred" : "required";
      push({ field: "facing", mode, test: { kind: "oneOf", values: dirs } }, facingMatch[0].trim());
    }
  }

  // Bedrooms total: "4+ bedrooms", "at least 4 beds", "4 bed"
  const beds = t.match(/(?:at least\s*)?(\d+)\s*(\+|plus)?\s*(?:bed(?:room)?s?|br|bd)\b/);
  if (beds) {
    const v = Number(beds[1]);
    if (v > 0 && v < 20) push({ field: "beds", mode: "required", test: { kind: "range", min: v } }, beds[0].trim());
  }
  const baths = t.match(/(?:at least\s*)?(\d+(?:\.5)?)\s*(\+|plus)?\s*(?:bath(?:room)?s?|ba)\b/);
  if (baths) {
    const v = Number(baths[1]);
    if (v > 0 && v < 20) push({ field: "baths", mode: "required", test: { kind: "range", min: v } }, baths[0].trim());
  }

  // Floor-level language
  const levelWord = /(downstairs|main[- ]level|main floor|first[- ]floor|ground floor|on main)/;
  const primaryLvl = t.match(new RegExp(`primary(?: bedroom| suite)?(?: is)?\\s*(?:on the\\s*)?${levelWord.source}`));
  const extraLvl = t.match(new RegExp(`(?:and|plus)\\s*(one|two|three|another|a|an|\\d+)\\s*(?:other|more|additional|guest)?\\s*bed(?:room)?s?\\s*(?:on the\\s*)?${levelWord.source}`));
  const anyLvl = t.match(new RegExp(`(one|two|three|four|\\d+)\\s*bed(?:room)?s?\\s*(?:on the\\s*)?${levelWord.source}`));
  const primaryAndOther = t.match(new RegExp(`primary(?: bedroom| suite)? and (one|two|another|a|an|\\d+)\\s*(?:other|more|guest)?\\s*bed(?:room)?s?\\s*${levelWord.source}`));

  let mainMin: number | null = null;
  let wantsPrimaryMain = false;
  let levelPhrase = "";
  if (primaryAndOther) {
    wantsPrimaryMain = true;
    mainMin = 1 + toNum(primaryAndOther[1]);
    levelPhrase = primaryAndOther[0];
  } else {
    if (primaryLvl) {
      wantsPrimaryMain = true;
      levelPhrase = primaryLvl[0];
      mainMin = 1;
    }
    if (extraLvl && primaryLvl) mainMin = 1 + toNum(extraLvl[1]);
    else if (anyLvl && !primaryLvl) {
      mainMin = toNum(anyLvl[1]);
      levelPhrase = anyLvl[0];
    }
  }
  if (mainMin != null || wantsPrimaryMain) {
    const usesDownstairs = /downstairs|first[- ]floor|ground floor/.test(levelPhrase);
    const mainRules = (): CriterionRule[] => [
      ...(wantsPrimaryMain ? [{ id: id("primaryLevel"), field: "primaryLevel" as const, mode: "required" as const, test: { kind: "oneOf" as const, values: ["main"] } }] : []),
      ...(mainMin != null ? [{ id: id("bedroomsMain"), field: "bedroomsMain" as const, mode: "required" as const, test: { kind: "range" as const, min: mainMin } }] : []),
    ];
    if (usesDownstairs) {
      // "Downstairs" is ambiguous when a home has an entry level above a basement.
      clarifications.push({
        id: "level",
        question: `By “${levelPhrase.trim()}”, do you mean the main/entry level you walk in on?`,
        options: [
          { label: "Yes — main / entry level", apply: mainRules() },
          { label: "No — lower / basement level", apply: wantsPrimaryMain ? [{ id: id("primaryLevel"), field: "primaryLevel", mode: "required", test: { kind: "oneOf", values: ["lower"] } }] : [{ id: id("bedroomsLower"), field: "bedroomsLower", mode: "required", test: { kind: "range", min: mainMin ?? 1 } }] },
        ],
      });
      recognized.push(levelPhrase.trim());
    } else {
      for (const r of mainRules()) c.rules.push(r);
      recognized.push(levelPhrase.trim());
    }
  }

  // Garage
  const garage = t.match(/(\d+|one|two|three|four)\s*(?:\+|plus)?\s*-?\s*(?:car|bay)?\s*garage/);
  if (garage) push({ field: "garageSpaces", mode: "required", test: { kind: "range", min: toNum(garage[1]) } }, garage[0].trim());

  // Pool
  if (/\b(?:no|without(?: a)?|avoid(?: a)?)\s+private pool\b/.test(t)) {
    // "private" settles it: exclude private pools only, no question needed.
    push({ field: "privatePool", mode: "avoid", test: { kind: "bool" } }, "no private pool");
  } else if (/\bno pool\b|\bwithout (?:a )?pool\b|\bavoid (?:a )?pool\b/.test(t)) {
    clarifications.push({
      id: "pool",
      question: "“No pool” — exclude homes with a private pool only, or also neighborhoods with a community pool?",
      options: [
        { label: "Private pool only", apply: [{ id: id("privatePool"), field: "privatePool", mode: "avoid", test: { kind: "bool" } }] },
        {
          label: "Private and community",
          apply: [
            { id: id("privatePool"), field: "privatePool", mode: "avoid", test: { kind: "bool" } },
            { id: id("communityPool"), field: "communityPool", mode: "avoid", test: { kind: "bool" } },
          ],
        },
      ],
    });
    recognized.push("no pool");
  } else if (/\b(?:with (?:a )?)?(?:private )?pool\b/.test(t) && /\bpool\b/.test(t)) {
    push({ field: "privatePool", mode: "preferred", test: { kind: "bool" } }, "pool");
  }

  // Misc yes/no features
  if (/\bstep[- ]free\b|\bno steps\b|\bno stairs at (?:the )?entr/.test(t))
    push({ field: "stepFreeEntry", mode: "required", test: { kind: "bool" } }, "step-free entry");
  if (/\boffice\b|\bstudy\b/.test(t)) push({ field: "officeMain", mode: "preferred", test: { kind: "bool" } }, "office");
  if (/\bnew construction\b|\bnew build\b/.test(t)) push({ field: "newConstruction", mode: "required", test: { kind: "bool" } }, "new construction");
  if (/\bno hoa\b/.test(t)) push({ field: "hoaMonthly", mode: "required", test: { kind: "range", max: 0 } }, "no HOA");
  if (/\branch\b|\bsingle[- ]story\b|\bone[- ]story\b/.test(t)) push({ field: "stories", mode: "required", test: { kind: "range", max: 1 } }, "single story");

  // Activity window
  const win = t.match(/(?:listed|new)\s*(?:in|within)\s*(?:the\s*)?(?:(?:last|past)\s*)?(\d+)\s*(hours?|hrs?|h|days?|d)\b/);
  if (win) {
    const v = Number(win[1]);
    const hrs = /^d/.test(win[2]) ? v * 24 : v;
    if (hrs > 0) {
      c.activityWindowHours = hrs;
      recognized.push(win[0].trim());
    }
  }

  // Things we deliberately don't model as filters.
  for (const [re, label] of [
    [/\bschool(?:s| district)?\b/, "school assignment (needs a licensed school-boundary source)"],
    [/\bsafe(?:st)? neighbo/, "neighborhood ‘safety’ (not a filter we provide)"],
    [/\bquiet\b/, "quietness (needs manual verification)"],
  ] as [RegExp, string][]) if (re.test(t)) unsupported.push(label);

  return { criteria: c, clarifications, recognized, unsupported };
}

/** Apply a clarification choice to parsed criteria (replacing same-field rules). */
export function applyClarification(c: SearchCriteria, rules: CriterionRule[]): SearchCriteria {
  const fields = new Set(rules.map((r) => `${r.field}:${r.mode}`));
  return { ...c, rules: [...c.rules.filter((r) => !fields.has(`${r.field}:${r.mode}`)), ...rules] };
}
