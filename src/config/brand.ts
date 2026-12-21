/**
 * Central brand configuration. "Vastu Ready" is the working product name; other
 * candidates (Domiq, Avenor, Veyra, Aveniq, …) are NOT approved or cleared. A
 * rename changes this file only — never route paths, database names or billing
 * objects. The logo is a provisional typographic mark until an approved identity
 * exists (see docs/DESIGN_SYSTEM.md → Brand).
 */
export const brand = {
  name: "Vastu Ready",
  shortName: "Vastu Ready",
  /** Single character used in the provisional monogram tile. */
  monogram: "V",
  /** "provisional" until the owner approves a final name, logo and trademark. */
  identityStatus: "provisional" as "provisional" | "approved",
  tagline: "Find the right home. Make the right move.",
  altTagline: "Real estate intelligence, simplified.",
  oneLiner:
    "One shared space where buyers and their agent find, compare, verify and decide on homes — with optional Vastu facing tools.",
  description:
    "Match homes to what your household actually needs, see what's confirmed versus still unknown, and decide together with your agent — without emailing listing links back and forth.",
  supportEmail: "hello@vastuready.example",
  /** MVP market. Architecture supports more markets later. */
  market: "Raleigh, North Carolina",
  frameworks: ["vastu"] as const,
  legalName: "Vastu Ready, Inc. (working name)",
  /** Browser UI colour (matches --vr-brand / dark canvas). */
  themeColor: { light: "#123d34", dark: "#101916" },
} as const;

export type Brand = typeof brand;
