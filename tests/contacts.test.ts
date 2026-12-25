import { describe, it, expect } from "vitest";
import { parseCsv, guessMapping, planImport, findDuplicates, mergePreview, newContact, setStage, logActivity, smartListCounts, exportCsv, draftFollowUp, normPhone, type SmartListContext } from "@/domain/contacts";

const at = Date.UTC(2026, 11, 24, 15);
const ctx = { at, by: "agent", fileName: "leads.csv", idFor: (i: number) => `c${i}` };
const noWs: SmartListContext = { now: at, workspace: () => null };

describe("CSV parsing", () => {
  it("handles quotes, escaped quotes, CRLF and embedded newlines", () => {
    const rows = parseCsv('Name,Notes\r\n"Doe, Jane","said ""hi""\nthen left"\r\nBob,x\r\n');
    expect(rows).toEqual([["Name", "Notes"], ["Doe, Jane", 'said "hi"\nthen left'], ["Bob", "x"]]);
  });
  it("guesses common header names", () => {
    expect(guessMapping(["First Name", "Last Name", "E-mail", "Mobile Phone", "Lead Source", "Tags", "Foo"])).toEqual(["first", "last", "email", "phone", "source", "tags", "ignore"]);
  });
});

describe("import plan", () => {
  const csv = "First,Last,Email,Phone,Stage,Opt-in\nAna,Lee,ana@x.com,919-555-0100,Lead,yes\n,,nobody@x.com,,,\nBo,Ng,not-an-email,,,\nCy,Ox,cy@x.com,555,,\nDee,Ru,ANA@X.COM,,,\nEd,Po,ed@x.com,,Weird,\n";
  const rows = parseCsv(csv);
  const plan = planImport(rows, guessMapping(rows[0]), [], ctx);
  it("creates only valid, unique rows", () => {
    expect(plan.create.map((c) => c.name)).toEqual(["Ana Lee"]);
    expect(plan.total).toBe(6);
  });
  it("reports each bad row with a reason", () => {
    expect(plan.errors).toEqual([
      { row: 2, reason: "Missing name" },
      { row: 3, reason: 'Invalid email "not-an-email"' },
      { row: 4, reason: `Phone "555" isn't a 10-digit US number` },
      { row: 6, reason: 'Unknown stage "Weird"' },
    ]);
  });
  it("catches a duplicate of an earlier row in the same file (case-insensitive email)", () => {
    expect(plan.duplicates).toEqual([{ row: 5, name: "Dee Ru", matches: [{ contactId: "c0", reason: "Same email" }] }]);
  });
  it("records consent only when the file says so, with the file as source", () => {
    expect(plan.create[0].consent.email).toEqual({ status: "granted", at, source: "CSV import: leads.csv" });
    expect(plan.create[0].consent.sms.status).toBe("unknown");
  });
  it("re-importing the same file creates nothing (idempotent)", () => {
    const again = planImport(rows, guessMapping(rows[0]), plan.create, ctx);
    expect(again.create).toHaveLength(0);
  });
  it("requires a name column", () => {
    expect(planImport([["Email"], ["a@b.co"]], ["email"], [], ctx).errors[0].reason).toMatch(/name column/);
  });
});

describe("duplicates and merge", () => {
  const a = newContact({ name: "Ana", emails: ["a@x.com"], consent: { email: { status: "denied", at: at + 10, source: "form" }, sms: { status: "unknown", at: null, source: null }, call: { status: "unknown", at: null, source: null } } }, at, "agent", "a");
  const b = newContact({ name: "Ana L", emails: ["a@x.com"], phones: ["9195550100"], tags: ["vip"], consent: { email: { status: "granted", at, source: "csv" }, sms: { status: "granted", at, source: "csv" }, call: { status: "unknown", at: null, source: null } } }, at, "agent", "b");
  it("name alone isn't a duplicate", () => {
    expect(findDuplicates({ emails: [], phones: [], externalId: null }, [a])).toEqual([]);
  });
  it("merge preview keeps the newer consent decision and never overwrites a later denial", () => {
    const m = mergePreview(a, b, at + 20, "agent");
    expect(m.result.consent.email.status).toBe("denied");
    expect(m.result.consent.sms.status).toBe("granted");
    expect(m.result.phones).toEqual(["9195550100"]);
    expect(m.changes.join(" ")).toMatch(/Adds phone/);
  });
});

describe("stage and activity audit", () => {
  it("stage change is recorded with actor", () => {
    const c = setStage(newContact({ name: "X" }, at, "agent", "x"), "active", at + 1, "agent");
    expect(c.activity.at(-1)).toMatchObject({ kind: "stage", text: "Stage Lead → Active buyer", by: "agent" });
  });
  it("only real touches update last contact", () => {
    let c = newContact({ name: "X" }, at, "agent", "x");
    c = logActivity(c, "note", "thinking about it", at + 5, "agent");
    expect(c.lastContactAt).toBeNull();
    c = logActivity(c, "call", "left voicemail", at + 6, "agent");
    expect(c.lastContactAt).toBe(at + 6);
  });
});

describe("smart lists", () => {
  it("counts by real fields only", () => {
    const fresh = newContact({ name: "New", emails: ["n@x.com"] }, at - 86_400_000, "agent", "n");
    const due = { ...newContact({ name: "Due" }, at - 30 * 86_400_000, "agent", "d"), followUpAt: at - 1000, stage: "active" as const };
    const closed = { ...newContact({ name: "Old" }, at - 400 * 86_400_000, "agent", "o"), stage: "closed" as const };
    const counts = smartListCounts([fresh, due, closed], noWs);
    expect(counts.new_leads).toBe(1);
    expect(counts.follow_up_due).toBe(1);
    expect(counts.past_clients).toBe(1);
    expect(counts.no_consent).toBe(1);
    expect(counts.stalled).toBe(1); // "Due": active, nothing in 30 days
  });
});

describe("export and drafts", () => {
  it("neutralises spreadsheet formulas in exports", () => {
    const c = newContact({ name: "=HYPERLINK(\"x\")" }, at, "agent", "f");
    expect(exportCsv([c]).split("\n")[1].startsWith(`"'=HYPERLINK`)).toBe(true);
  });
  it("drafts use only the record's facts and are plain text", () => {
    const d = draftFollowUp(newContact({ name: "Priya Shah" }, at, "agent", "p"), "share_homes", "Sam", { homes: ["12 Elm St"] });
    expect(d.body).toContain("Hi Priya");
    expect(d.body).toContain("• 12 Elm St");
  });
  it("normalises US phones", () => {
    expect(normPhone("+1 (919) 555-0100")).toBe("9195550100");
    expect(normPhone("555-0100")).toBeNull();
  });
});
