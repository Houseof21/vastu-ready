/**
 * Contacts — first-class CRM records, independent of workspaces and deals.
 *
 * Rules: minimal data (no demographic, religious or other protected-trait
 * fields, no inferred "intent" scores); consent is per channel with time and
 * source; stage changes are explicit with an audit entry; nothing here sends a
 * message — drafts are text for a person to review.
 */
import { STAGES, STAGE_LABEL, type Stage } from "./crm";

export type ContactType = "buyer" | "seller" | "buyer_seller" | "renter" | "past_client" | "partner" | "other";
export const CONTACT_TYPE_LABEL: Record<ContactType, string> = {
  buyer: "Buyer",
  seller: "Seller",
  buyer_seller: "Buyer & seller",
  renter: "Renter",
  past_client: "Past client",
  partner: "Partner / vendor",
  other: "Other",
};

export type Channel = "email" | "sms" | "call";
export type ConsentStatus = "granted" | "denied" | "unknown";
export type Consent = { status: ConsentStatus; at: number | null; source: string | null };

export type ContactActivity = {
  id: string;
  at: number;
  kind: "note" | "call" | "email" | "text" | "meeting" | "stage" | "import" | "merge" | "created" | "task";
  text: string;
  /** Who did it — a person, never a model. */
  by: string;
};

export type Contact = {
  id: string;
  name: string;
  emails: string[];
  phones: string[];
  type: ContactType;
  stage: Stage;
  owner: string | null;
  source: string | null;
  tags: string[];
  consent: Record<Channel, Consent>;
  /** User-entered next follow-up (ms epoch), never auto-generated. */
  followUpAt: number | null;
  lastContactAt: number | null;
  /** Linked client workspace, when one exists. */
  workspaceId: string | null;
  createdAt: number;
  updatedAt: number;
  activity: ContactActivity[];
  /** Set when imported/synced from another system, for idempotent dedupe. */
  externalId?: string | null;
  /** Shown to the agent only. */
  notes?: string;
};

const unknownConsent = (): Consent => ({ status: "unknown", at: null, source: null });

export function newContact(input: Partial<Contact> & { name: string }, at: number, by: string, id: string): Contact {
  return {
    id,
    name: input.name.trim().slice(0, 120),
    emails: (input.emails ?? []).map(normEmail).filter(Boolean) as string[],
    phones: (input.phones ?? []).map(normPhone).filter(Boolean) as string[],
    type: input.type ?? "buyer",
    stage: input.stage ?? "lead",
    owner: input.owner ?? null,
    source: input.source ?? null,
    tags: uniq((input.tags ?? []).map(normTag).filter(Boolean)),
    consent: input.consent ?? { email: unknownConsent(), sms: unknownConsent(), call: unknownConsent() },
    followUpAt: input.followUpAt ?? null,
    lastContactAt: input.lastContactAt ?? null,
    workspaceId: input.workspaceId ?? null,
    createdAt: at,
    updatedAt: at,
    activity: [{ id: `${id}:created`, at, kind: "created", text: input.source ? `Created (source: ${input.source})` : "Created", by }],
    externalId: input.externalId ?? null,
    notes: input.notes ?? "",
  };
}

// ---- normalisation ----------------------------------------------------------

const uniq = <T,>(a: T[]) => [...new Set(a)];
export function normEmail(s: string | null | undefined): string | null {
  const v = (s ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v : null;
}
/** US-centric: keep digits, drop a leading country 1. Returns null when not a plausible number. */
export function normPhone(s: string | null | undefined): string | null {
  let d = (s ?? "").replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? d : null;
}
export function formatPhone(d: string): string {
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : d;
}
export function normTag(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 40);
}

// ---- duplicates -------------------------------------------------------------

export type DuplicateMatch = { contactId: string; reason: string };

/** Duplicates within the tenant: same email, same phone, or same external id. Name alone is never enough. */
export function findDuplicates(c: Pick<Contact, "emails" | "phones" | "externalId">, pool: Contact[], ignoreId?: string): DuplicateMatch[] {
  const out: DuplicateMatch[] = [];
  for (const o of pool) {
    if (o.id === ignoreId) continue;
    if (c.externalId && o.externalId && c.externalId === o.externalId) out.push({ contactId: o.id, reason: "Same external ID" });
    else if (c.emails.some((e) => o.emails.includes(e))) out.push({ contactId: o.id, reason: "Same email" });
    else if (c.phones.some((p) => o.phones.includes(p))) out.push({ contactId: o.id, reason: "Same phone" });
  }
  return out;
}

export type MergePreview = { keep: Contact; drop: Contact; result: Contact; changes: string[] };

/** What a merge would do — nothing is changed until the agent confirms. */
export function mergePreview(keep: Contact, drop: Contact, at: number, by: string): MergePreview {
  const changes: string[] = [];
  const emails = uniq([...keep.emails, ...drop.emails]);
  const phones = uniq([...keep.phones, ...drop.phones]);
  const tags = uniq([...keep.tags, ...drop.tags]);
  if (emails.length > keep.emails.length) changes.push(`Adds email ${emails.filter((e) => !keep.emails.includes(e)).join(", ")}`);
  if (phones.length > keep.phones.length) changes.push(`Adds phone ${phones.filter((p) => !keep.phones.includes(p)).map(formatPhone).join(", ")}`);
  if (tags.length > keep.tags.length) changes.push(`Adds tags ${tags.filter((t) => !keep.tags.includes(t)).join(", ")}`);
  // Consent: the most recent explicit decision per channel wins; a denial is never overwritten by an older grant.
  const consent = { ...keep.consent };
  for (const ch of ["email", "sms", "call"] as Channel[]) {
    const a = keep.consent[ch];
    const b = drop.consent[ch];
    if (b.status !== "unknown" && (a.status === "unknown" || (b.at ?? 0) > (a.at ?? 0))) {
      consent[ch] = b;
      changes.push(`Uses ${ch} consent "${b.status}" from the merged record (more recent)`);
    }
  }
  if (drop.activity.length) changes.push(`Moves ${drop.activity.length} activity entr${drop.activity.length === 1 ? "y" : "ies"}`);
  const result: Contact = {
    ...keep,
    emails,
    phones,
    tags,
    consent,
    source: keep.source ?? drop.source,
    owner: keep.owner ?? drop.owner,
    followUpAt: minDefined(keep.followUpAt, drop.followUpAt),
    lastContactAt: maxDefined(keep.lastContactAt, drop.lastContactAt),
    workspaceId: keep.workspaceId ?? drop.workspaceId,
    notes: [keep.notes, drop.notes].filter(Boolean).join("\n\n"),
    updatedAt: at,
    activity: [...keep.activity, ...drop.activity, { id: `${keep.id}:merge:${drop.id}`, at, kind: "merge" as const, text: `Merged with ${drop.name}`, by }].sort((x, y) => x.at - y.at),
  };
  return { keep, drop, result, changes };
}
const minDefined = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.min(a, b));
const maxDefined = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.max(a, b));

// ---- stage ------------------------------------------------------------------

export function setStage(c: Contact, to: Stage, at: number, by: string): Contact {
  if (c.stage === to) return c;
  return {
    ...c,
    stage: to,
    updatedAt: at,
    activity: [...c.activity, { id: `${c.id}:stage:${at}`, at, kind: "stage", text: `Stage ${STAGE_LABEL[c.stage]} → ${STAGE_LABEL[to]}`, by }],
  };
}

export function logActivity(c: Contact, kind: ContactActivity["kind"], text: string, at: number, by: string): Contact {
  const touches = kind === "call" || kind === "email" || kind === "text" || kind === "meeting";
  return {
    ...c,
    updatedAt: at,
    lastContactAt: touches ? Math.max(c.lastContactAt ?? 0, at) : c.lastContactAt,
    activity: [...c.activity, { id: `${c.id}:${kind}:${at}`, at, kind, text: text.slice(0, 2000), by }],
  };
}

// ---- CSV --------------------------------------------------------------------

/** RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF, embedded newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else q = false;
      } else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

export type ImportField = "name" | "first" | "last" | "email" | "phone" | "type" | "stage" | "source" | "tags" | "notes" | "external_id" | "email_consent" | "ignore";
export const IMPORT_FIELD_LABEL: Record<ImportField, string> = {
  name: "Full name",
  first: "First name",
  last: "Last name",
  email: "Email",
  phone: "Phone",
  type: "Contact type",
  stage: "Stage",
  source: "Lead source",
  tags: "Tags (comma or ; separated)",
  notes: "Notes",
  external_id: "External ID",
  email_consent: "Email consent (yes/no)",
  ignore: "Don't import",
};

const HEADER_GUESS: [RegExp, ImportField][] = [
  [/^(full\s*)?name$|^contact$/i, "name"],
  [/^first(\s*name)?$|^given/i, "first"],
  [/^last(\s*name)?$|^surname|^family/i, "last"],
  [/e-?mail/i, "email"],
  [/phone|mobile|cell/i, "phone"],
  [/^type$|contact\s*type|role/i, "type"],
  [/stage|status/i, "stage"],
  [/source|campaign|origin/i, "source"],
  [/tags?|labels?/i, "tags"],
  [/notes?|comments?/i, "notes"],
  [/^id$|external|crm\s*id/i, "external_id"],
  [/consent|opt.?in|subscribed/i, "email_consent"],
];

export function guessMapping(headers: string[]): ImportField[] {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const hit = HEADER_GUESS.find(([re, f]) => re.test(h.trim()) && (f === "tags" || !used.has(f)));
    const f = hit ? hit[1] : "ignore";
    if (f !== "ignore") used.add(f);
    return f;
  });
}

export type ImportRowError = { row: number; reason: string };
export type ImportPlan = {
  create: Contact[];
  /** Rows that match an existing contact (or an earlier row): not created; offer a merge instead. */
  duplicates: { row: number; name: string; matches: DuplicateMatch[] }[];
  errors: ImportRowError[];
  total: number;
};

const STAGE_GUESS: Record<string, Stage> = Object.fromEntries([
  ...STAGES.map((s) => [s, s]),
  ...STAGES.map((s) => [STAGE_LABEL[s].toLowerCase(), s]),
  ["new", "lead"],
  ["contacted", "lead"],
  ["qualified", "active"],
  ["nurture", "archived"],
  ["lost", "archived"],
  ["past client", "closed"],
]) as Record<string, Stage>;

const TYPE_GUESS: Record<string, ContactType> = {
  buyer: "buyer",
  seller: "seller",
  both: "buyer_seller",
  "buyer & seller": "buyer_seller",
  "buyer/seller": "buyer_seller",
  renter: "renter",
  tenant: "renter",
  "past client": "past_client",
  sphere: "other",
  partner: "partner",
  vendor: "partner",
};

/**
 * Turn CSV rows into new contacts. Validates every row, reports exact row
 * numbers (1 = first data row after the header) and reasons, and never creates
 * a duplicate of an existing contact or of an earlier row in the same file.
 * Consent is "granted" only when the file explicitly says so, with the file as source.
 */
export function planImport(
  rows: string[][],
  mapping: ImportField[],
  existing: Contact[],
  ctx: { at: number; by: string; fileName: string; idFor: (i: number) => string; maxRows?: number },
): ImportPlan {
  const max = ctx.maxRows ?? 5000;
  const data = rows.slice(1);
  const plan: ImportPlan = { create: [], duplicates: [], errors: [], total: data.length };
  if (!mapping.includes("name") && !(mapping.includes("first") || mapping.includes("last"))) {
    plan.errors.push({ row: 0, reason: "Map a name column (full name, or first/last)." });
    return plan;
  }
  if (data.length > max) {
    plan.errors.push({ row: 0, reason: `File has ${data.length} rows; the limit is ${max} per import.` });
    return plan;
  }
  const pool = [...existing];
  data.forEach((r, i) => {
    const rowNo = i + 1;
    const get = (f: ImportField) => mapping.map((m, j) => (m === f ? (r[j] ?? "").trim() : "")).filter(Boolean);
    const name = (get("name")[0] ?? [get("first")[0], get("last")[0]].filter(Boolean).join(" ")).trim();
    if (!name) return plan.errors.push({ row: rowNo, reason: "Missing name" });
    if (name.length > 120) return plan.errors.push({ row: rowNo, reason: "Name longer than 120 characters" });
    const rawEmails = get("email").flatMap((x) => x.split(/[;,]/)).map((x) => x.trim()).filter(Boolean);
    const emails = rawEmails.map(normEmail);
    if (emails.some((e) => e == null)) return plan.errors.push({ row: rowNo, reason: `Invalid email "${rawEmails[emails.findIndex((e) => e == null)]}"` });
    const rawPhones = get("phone").flatMap((x) => x.split(/[;]/)).map((x) => x.trim()).filter(Boolean);
    const phones = rawPhones.map(normPhone);
    if (phones.some((p) => p == null)) return plan.errors.push({ row: rowNo, reason: `Phone "${rawPhones[phones.findIndex((p) => p == null)]}" isn't a 10-digit US number` });
    const stageRaw = (get("stage")[0] ?? "").toLowerCase();
    const stage = stageRaw ? STAGE_GUESS[stageRaw] : "lead";
    if (!stage) return plan.errors.push({ row: rowNo, reason: `Unknown stage "${get("stage")[0]}"` });
    const typeRaw = (get("type")[0] ?? "").toLowerCase();
    const type = typeRaw ? TYPE_GUESS[typeRaw] ?? (CONTACT_TYPE_LABEL as Record<string, string>)[typeRaw] as ContactType | undefined : "buyer";
    if (!type) return plan.errors.push({ row: rowNo, reason: `Unknown contact type "${get("type")[0]}"` });
    const consentRaw = (get("email_consent")[0] ?? "").toLowerCase();
    const consentEmail: Consent =
      /^(y|yes|true|1|opted.?in|subscribed)$/.test(consentRaw)
        ? { status: "granted", at: ctx.at, source: `CSV import: ${ctx.fileName}` }
        : /^(n|no|false|0|opted.?out|unsubscribed)$/.test(consentRaw)
          ? { status: "denied", at: ctx.at, source: `CSV import: ${ctx.fileName}` }
          : unknownConsent();
    const externalId = get("external_id")[0] ?? null;
    const draft = { emails: emails as string[], phones: phones as string[], externalId };
    const dup = findDuplicates(draft, pool);
    if (dup.length) return plan.duplicates.push({ row: rowNo, name, matches: dup });
    const c = newContact(
      {
        name,
        emails: draft.emails,
        phones: draft.phones,
        type,
        stage,
        source: get("source")[0] ?? `CSV import`,
        tags: get("tags").flatMap((t) => t.split(/[;,]/)),
        notes: get("notes").join("\n"),
        externalId,
        consent: { email: consentEmail, sms: unknownConsent(), call: unknownConsent() },
      },
      ctx.at,
      ctx.by,
      ctx.idFor(i),
    );
    c.activity.push({ id: `${c.id}:import`, at: ctx.at, kind: "import", text: `Imported from ${ctx.fileName} (row ${rowNo})`, by: ctx.by });
    plan.create.push(c);
    pool.push(c);
  });
  return plan;
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) || /^[=+\-@\t]/.test(v) ? `"${(/^[=+\-@\t]/.test(v) ? "'" : "") + v.replace(/"/g, '""')}"` : v);

/** CSV export of the selected contacts. Cells starting with = + - @ are neutralised (spreadsheet formula injection). */
export function exportCsv(cs: Contact[]): string {
  const head = ["Name", "Emails", "Phones", "Type", "Stage", "Source", "Tags", "Email consent", "Last contact", "Follow-up"];
  const lines = cs.map((c) =>
    [
      c.name,
      c.emails.join("; "),
      c.phones.map(formatPhone).join("; "),
      CONTACT_TYPE_LABEL[c.type],
      STAGE_LABEL[c.stage],
      c.source ?? "",
      c.tags.join("; "),
      c.consent.email.status,
      c.lastContactAt ? new Date(c.lastContactAt).toISOString().slice(0, 10) : "",
      c.followUpAt ? new Date(c.followUpAt).toISOString().slice(0, 10) : "",
    ].map(csvCell).join(","),
  );
  return [head.join(","), ...lines].join("\n");
}

// ---- smart lists ------------------------------------------------------------

export type SmartListId =
  | "new_leads"
  | "never_contacted"
  | "follow_up_due"
  | "unread_reply"
  | "no_criteria"
  | "tour_requested"
  | "stalled"
  | "past_clients"
  | "no_consent";

export type SmartListContext = {
  now: number;
  /** Per linked workspace: real activity signals (never inferred). */
  workspace: (id: string) => { unanswered: number; tourRequests: number; hasCriteria: boolean; lastActivityAt: number | null } | null;
};

export type SmartList = { id: SmartListId; label: string; reason: string; test: (c: Contact, x: SmartListContext) => boolean };

const DAY = 86_400_000;
export const SMART_LISTS: SmartList[] = [
  { id: "new_leads", label: "New leads", reason: "Stage Lead, created in the last 7 days", test: (c, x) => c.stage === "lead" && x.now - c.createdAt <= 7 * DAY },
  { id: "never_contacted", label: "No contact yet", reason: "No call, email, text or meeting logged", test: (c) => c.lastContactAt == null && c.stage !== "archived" && c.stage !== "closed" },
  { id: "follow_up_due", label: "Follow-up due", reason: "Follow-up date you set is today or earlier", test: (c, x) => c.followUpAt != null && c.followUpAt <= endOfDay(x.now) },
  { id: "unread_reply", label: "Waiting on your reply", reason: "Client's last message in the shared workspace has no reply", test: (c, x) => !!c.workspaceId && (x.workspace(c.workspaceId)?.unanswered ?? 0) > 0 },
  { id: "tour_requested", label: "Tour requested", reason: "A tour request in the workspace isn't booked yet", test: (c, x) => !!c.workspaceId && (x.workspace(c.workspaceId)?.tourRequests ?? 0) > 0 },
  {
    id: "no_criteria",
    label: "No criteria yet",
    reason: "Active buyer without saved requirements",
    test: (c, x) => (c.type === "buyer" || c.type === "buyer_seller") && c.stage !== "archived" && c.stage !== "closed" && !(c.workspaceId && x.workspace(c.workspaceId)?.hasCriteria),
  },
  {
    id: "stalled",
    label: "Stalled",
    reason: "Active stage with no logged contact or workspace activity in 21 days",
    test: (c, x) => {
      if (c.stage === "lead" || c.stage === "archived" || c.stage === "closed") return false;
      const ws = c.workspaceId ? x.workspace(c.workspaceId)?.lastActivityAt ?? null : null;
      const last = Math.max(c.lastContactAt ?? 0, ws ?? 0, c.createdAt);
      return x.now - last > 21 * DAY;
    },
  },
  { id: "past_clients", label: "Past clients", reason: "Closed, or marked past client", test: (c) => c.stage === "closed" || c.type === "past_client" },
  { id: "no_consent", label: "No email consent recorded", reason: "Email consent unknown — don't add to email campaigns", test: (c) => c.emails.length > 0 && c.consent.email.status === "unknown" },
];

function endOfDay(now: number): number {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function smartListCounts(cs: Contact[], x: SmartListContext): Record<SmartListId, number> {
  const out = Object.fromEntries(SMART_LISTS.map((l) => [l.id, 0])) as Record<SmartListId, number>;
  for (const c of cs) for (const l of SMART_LISTS) if (l.test(c, x)) out[l.id]++;
  return out;
}

// ---- follow-up drafts (templates, not AI) -----------------------------------

export type DraftPurpose = "check_in" | "share_homes" | "tour_followup" | "criteria" | "verification";
export const DRAFT_LABEL: Record<DraftPurpose, string> = {
  check_in: "Check in",
  share_homes: "New homes to look at",
  tour_followup: "After a tour",
  criteria: "Ask for their must-haves",
  verification: "Question for a listing agent",
};

/**
 * A draft for the agent to edit and send themselves. Built from a template and
 * the contact's own record — it states nothing the record doesn't hold, and it
 * is never sent automatically.
 */
export function draftFollowUp(c: Contact, purpose: DraftPurpose, agentName: string, extra?: { homes?: string[]; question?: string }): { subject: string; body: string } {
  const first = c.name.split(/\s+/)[0] || c.name;
  const sign = agentName ? `\n\n${agentName}` : "";
  switch (purpose) {
    case "check_in":
      return { subject: "Checking in", body: `Hi ${first},\n\nI wanted to check in on your home search. Has anything changed in what you're looking for or your timing?${sign}` };
    case "share_homes": {
      const list = extra?.homes?.length ? `\n\n${extra.homes.map((h) => `• ${h}`).join("\n")}` : "";
      return { subject: "A few homes to look at", body: `Hi ${first},\n\nI added some homes to our shared workspace that look like a fit.${list}\n\nRate them or leave a comment there and I'll follow up.${sign}` };
    }
    case "tour_followup":
      return { subject: "Thoughts on the tour?", body: `Hi ${first},\n\nThanks for touring with me. What stood out, good or bad? Your notes help me narrow the next set of homes.${sign}` };
    case "criteria":
      return { subject: "What matters most in your next home", body: `Hi ${first},\n\nSo I can send only homes that fit, could you fill in your must-haves and nice-to-haves? It takes about five minutes, and you can skip anything.${sign}` };
    case "verification":
      return {
        subject: "Question about your listing",
        body: `Hi,\n\nI have a buyer interested in this home. Could you confirm: ${extra?.question ?? "[the detail to confirm]"}?\n\nThank you.${sign}`,
      };
  }
}
