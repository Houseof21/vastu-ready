"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Plus, Upload, Copy, Check, Users } from "lucide-react";
import { useUserState } from "@/components/providers/user-state";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/primitives";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState, PageHeader, relativeTime } from "@/components/ui/status";
import { useNow } from "@/lib/use-matches";
import { STAGES, STAGE_LABEL, crmOf, workspaceFacts, type Stage } from "@/domain/crm";
import {
  CONTACT_TYPE_LABEL,
  DRAFT_LABEL,
  IMPORT_FIELD_LABEL,
  SMART_LISTS,
  draftFollowUp,
  exportCsv,
  findDuplicates,
  formatPhone,
  guessMapping,
  logActivity,
  mergePreview,
  newContact,
  normEmail,
  normPhone,
  normTag,
  parseCsv,
  planImport,
  setStage,
  smartListCounts,
  type Channel,
  type Contact,
  type ContactActivity,
  type ContactType,
  type DraftPurpose,
  type ImportField,
  type ImportPlan,
  type SmartListContext,
  type SmartListId,
} from "@/domain/contacts";

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`);
const ME = "agent";
const fmtDate = (t: number | null) => (t ? new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "—");

const CONSENT_TONE = { granted: "confirmed", denied: "fail", unknown: "unknown" } as const;
const CONSENT_TEXT = { granted: "Yes", denied: "No", unknown: "Unknown" } as const;

export function ContactsView() {
  const { contacts, workspaces, savedSearches, upsertContacts, removeContacts, realtorProfile } = useUserState();
  const now = useNow();
  const [list, setList] = React.useState<SmartListId | "all">("all");
  const [q, setQ] = React.useState("");
  const [stage, setStageFilter] = React.useState<Stage | "">("");
  const [type, setType] = React.useState<ContactType | "">("");
  const [tag, setTag] = React.useState("");
  const [sel, setSel] = React.useState<Set<string>>(new Set());
  const [open, setOpen] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [bulkStage, setBulkStage] = React.useState<Stage | "">("");
  const [bulkTag, setBulkTag] = React.useState("");
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [toast, setToast] = React.useState<string | null>(null);

  const ctx: SmartListContext = React.useMemo(() => {
    const byId = new Map(workspaces.map((w) => [w.id, w]));
    return {
      now,
      workspace: (id) => {
        const w = byId.get(id);
        return w ? workspaceFacts(w, savedSearches.some((s) => s.workspaceId === id), now) : null;
      },
    };
  }, [workspaces, savedSearches, now]);

  const counts = React.useMemo(() => smartListCounts(contacts, ctx), [contacts, ctx]);
  const tags = React.useMemo(() => [...new Set(contacts.flatMap((c) => c.tags))].sort(), [contacts]);
  const unlinked = workspaces.filter((w) => !contacts.some((c) => c.workspaceId === w.id));

  const shown = React.useMemo(() => {
    const smart = list === "all" ? null : SMART_LISTS.find((l) => l.id === list)!;
    const needle = q.trim().toLowerCase();
    const digits = needle.replace(/\D/g, "");
    return contacts
      .filter((c) => (smart ? smart.test(c, ctx) : true))
      .filter((c) => (stage ? c.stage === stage : true))
      .filter((c) => (type ? c.type === type : true))
      .filter((c) => (tag ? c.tags.includes(tag) : true))
      .filter((c) => !needle || c.name.toLowerCase().includes(needle) || c.emails.some((e) => e.includes(needle)) || (digits.length >= 3 && c.phones.some((p) => p.includes(digits))))
      .sort((a, b) => (b.lastContactAt ?? b.createdAt) - (a.lastContactAt ?? a.createdAt));
  }, [contacts, list, q, stage, type, tag, ctx]);

  const selected = shown.filter((c) => sel.has(c.id));
  const allSelected = shown.length > 0 && selected.length === shown.length;
  const flash = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(null), 4000);
  };

  function addWorkspaces() {
    const made = unlinked.map((w) => {
      const crm = crmOf(w);
      const c = newContact({ name: w.clientName || "Client", workspaceId: w.id, stage: crm.stage, source: crm.leadSource ?? "Client workspace" }, now, ME, uid());
      c.lastContactAt = crm.lastContactAt;
      return c;
    });
    upsertContacts(made);
    flash(`Added ${made.length} contact${made.length === 1 ? "" : "s"} from your client workspaces.`);
  }

  function download(cs: Contact[]) {
    const blob = new Blob([exportCsv(cs)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `revasa-contacts-${new Date(now).toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const current = open ? contacts.find((c) => c.id === open) ?? null : null;

  return (
    <div>
      <PageHeader
        title="Contacts"
        description="Everyone you work with, in one list. Saved in this browser (and to your account when sign-in is configured). Nothing here sends a message."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
              <Upload size={14} /> Import CSV
            </Button>
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus size={14} /> New contact
            </Button>
          </div>
        }
      />

      {unlinked.length ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-ink-2">
          <Users size={16} aria-hidden />
          <span className="flex-1">
            {unlinked.length} client workspace{unlinked.length === 1 ? " isn't" : "s aren't"} in Contacts yet.
          </span>
          <Button size="sm" variant="secondary" onClick={addWorkspaces}>
            Add {unlinked.length === 1 ? "it" : "them"} as contacts
          </Button>
        </div>
      ) : null}

      <div className="mt-5 grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        {/* Smart lists */}
        <nav aria-label="Smart lists" className="min-w-0">
          <ul className="flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            <SmartItem active={list === "all"} onClick={() => setList("all")} label="All contacts" n={contacts.length} />
            {SMART_LISTS.map((l) => (
              <SmartItem key={l.id} active={list === l.id} onClick={() => setList(l.id)} label={l.label} n={counts[l.id]} title={l.reason} />
            ))}
          </ul>
        </nav>

        <section aria-label="Contact list" className="min-w-0">
          {list !== "all" ? <p className="mb-2 text-xs text-muted">{SMART_LISTS.find((l) => l.id === list)?.reason}</p> : null}
          <div className="flex flex-wrap gap-2">
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email or phone"
              aria-label="Search contacts"
              className="h-10 min-w-[12rem] flex-1 rounded-sm border border-line-strong bg-surface px-3 text-sm"
            />
            <select aria-label="Filter by stage" value={stage} onChange={(e) => setStageFilter(e.target.value as Stage | "")} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm">
              <option value="">Any stage</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>{STAGE_LABEL[s]}</option>
              ))}
            </select>
            <select aria-label="Filter by type" value={type} onChange={(e) => setType(e.target.value as ContactType | "")} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm">
              <option value="">Any type</option>
              {(Object.keys(CONTACT_TYPE_LABEL) as ContactType[]).map((t) => (
                <option key={t} value={t}>{CONTACT_TYPE_LABEL[t]}</option>
              ))}
            </select>
            {tags.length ? (
              <select aria-label="Filter by tag" value={tag} onChange={(e) => setTag(e.target.value)} className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm">
                <option value="">Any tag</option>
                {tags.map((t) => (
                  <option key={t} value={t}>#{t}</option>
                ))}
              </select>
            ) : null}
          </div>

          <p className="mt-3 text-sm text-ink-2" data-contact-count={shown.length}>
            {shown.length} of {contacts.length} contact{contacts.length === 1 ? "" : "s"}
            {selected.length ? ` · ${selected.length} selected` : ""}
          </p>

          {selected.length ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2 text-sm" role="region" aria-label="Bulk actions">
              <select aria-label="Set stage for selected" value={bulkStage} onChange={(e) => setBulkStage(e.target.value as Stage | "")} className="h-9 rounded-sm border border-line-strong bg-surface px-2 text-sm">
                <option value="">Set stage…</option>
                {STAGES.map((s) => (
                  <option key={s} value={s}>{STAGE_LABEL[s]}</option>
                ))}
              </select>
              <Button
                size="sm"
                variant="secondary"
                disabled={!bulkStage}
                onClick={() => {
                  upsertContacts(selected.map((c) => setStage(c, bulkStage as Stage, now, ME)));
                  flash(`Moved ${selected.length} to ${STAGE_LABEL[bulkStage as Stage]}.`);
                  setBulkStage("");
                }}
              >
                Apply to {selected.length}
              </Button>
              <input value={bulkTag} onChange={(e) => setBulkTag(e.target.value)} placeholder="Add tag" aria-label="Tag to add to selected" className="h-9 w-28 rounded-sm border border-line-strong bg-surface px-2 text-sm" />
              <Button
                size="sm"
                variant="secondary"
                disabled={!normTag(bulkTag)}
                onClick={() => {
                  const t = normTag(bulkTag);
                  upsertContacts(selected.map((c) => (c.tags.includes(t) ? c : { ...c, tags: [...c.tags, t], updatedAt: now })));
                  flash(`Tagged ${selected.length} with #${t}.`);
                  setBulkTag("");
                }}
              >
                Tag
              </Button>
              <Button size="sm" variant="secondary" onClick={() => download(selected)}>
                <Download size={13} /> Export {selected.length}
              </Button>
              {confirmDelete ? (
                <span className="flex items-center gap-2">
                  Delete {selected.length} contact{selected.length === 1 ? "" : "s"}? Workspaces aren&apos;t affected.
                  <Button
                    size="sm"
                    onClick={() => {
                      removeContacts(selected.map((c) => c.id));
                      setSel(new Set());
                      setConfirmDelete(false);
                      flash(`Deleted ${selected.length}.`);
                    }}
                  >
                    Yes, delete
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
                </span>
              ) : (
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}>Delete…</Button>
              )}
            </div>
          ) : null}

          {toast ? (
            <p role="status" className="mt-2 rounded-sm bg-confirmed-soft px-3 py-2 text-sm text-confirmed">{toast}</p>
          ) : null}

          {contacts.length === 0 ? (
            <EmptyState
              className="mt-4"
              title="No contacts yet"
              body="Add one, import a CSV from your current CRM, or add your client workspaces."
              action={<Button size="sm" onClick={() => setCreating(true)}><Plus size={14} /> New contact</Button>}
            />
          ) : shown.length === 0 ? (
            <EmptyState className="mt-4" title="No contacts match" body="Clear a filter or pick another list." />
          ) : (
            <div className="mt-2 overflow-hidden rounded-lg border border-line bg-surface">
              <table className="w-full text-sm">
                <thead className="hidden bg-surface-2 text-left text-xs text-ink-2 md:table-header-group">
                  <tr>
                    <th className="w-10 px-3 py-2">
                      <input type="checkbox" aria-label="Select all shown" checked={allSelected} onChange={() => setSel(allSelected ? new Set() : new Set(shown.map((c) => c.id)))} />
                    </th>
                    <th className="px-3 py-2 font-medium">Name</th>
                    <th className="px-3 py-2 font-medium">Stage</th>
                    <th className="px-3 py-2 font-medium">Last contact</th>
                    <th className="px-3 py-2 font-medium">Follow-up</th>
                    <th className="px-3 py-2 font-medium">Email consent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-2">
                  {shown.map((c) => (
                    <tr key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3 md:table-row md:p-0">
                      <td className="md:px-3 md:py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${c.name}`}
                          checked={sel.has(c.id)}
                          onChange={() => setSel((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                        />
                      </td>
                      <td className="min-w-0 flex-1 md:px-3 md:py-2.5">
                        <button type="button" onClick={() => setOpen(c.id)} className="text-left font-semibold text-ink hover:underline">
                          {c.name}
                        </button>
                        <span className="block truncate text-xs text-muted">
                          {CONTACT_TYPE_LABEL[c.type]}
                          {c.emails[0] ? ` · ${c.emails[0]}` : ""}
                          {c.tags.length ? ` · ${c.tags.map((t) => `#${t}`).join(" ")}` : ""}
                        </span>
                      </td>
                      <td className="md:px-3 md:py-2.5"><Badge tone="neutral">{STAGE_LABEL[c.stage]}</Badge></td>
                      <td className="text-xs text-ink-2 md:px-3 md:py-2.5">{c.lastContactAt ? relativeTime(c.lastContactAt, now) : "Never"}</td>
                      <td className={`text-xs md:px-3 md:py-2.5 ${c.followUpAt && c.followUpAt < now ? "font-semibold text-review" : "text-ink-2"}`}>{c.followUpAt ? fmtDate(c.followUpAt) : "—"}</td>
                      <td className="md:px-3 md:py-2.5"><Badge tone={CONSENT_TONE[c.consent.email.status]}>{CONSENT_TEXT[c.consent.email.status]}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {contacts.length ? (
            <div className="mt-3">
              <Button size="sm" variant="ghost" onClick={() => download(shown)}>
                <Download size={13} /> Export {shown.length} shown
              </Button>
            </div>
          ) : null}
        </section>
      </div>

      {creating ? (
      <NewContactDialog
        open
        onClose={() => setCreating(false)}
        contacts={contacts}
        onSave={(c) => {
          upsertContacts([c]);
          setCreating(false);
          setOpen(c.id);
          flash(`Added ${c.name}.`);
        }}
        onOpenExisting={(id) => {
          setCreating(false);
          setOpen(id);
        }}
        now={now}
      />
      ) : null}
      {importing ? (
      <ImportDialog
        open
        onClose={() => setImporting(false)}
        contacts={contacts}
        now={now}
        onImport={(plan) => {
          upsertContacts(plan.create);
          setImporting(false);
          flash(`Imported ${plan.create.length}. Skipped ${plan.duplicates.length} duplicate${plan.duplicates.length === 1 ? "" : "s"} and ${plan.errors.length} row${plan.errors.length === 1 ? "" : "s"} with errors.`);
        }}
      />
      ) : null}
      {current ? (
        <ContactDrawer
          c={current}
          all={contacts}
          now={now}
          agentName={realtorProfile?.name ?? ""}
          workspaceName={workspaces.find((w) => w.id === current.workspaceId)?.clientName ?? null}
          onClose={() => setOpen(null)}
          onChange={(c) => upsertContacts([c])}
          onMerge={(result, dropId) => {
            upsertContacts([result]);
            removeContacts([dropId]);
            flash("Merged.");
          }}
        />
      ) : null}
    </div>
  );
}

function SmartItem({ active, onClick, label, n, title }: { active: boolean; onClick: () => void; label: string; n: number; title?: string }) {
  return (
    <li>
      <button
        type="button"
        title={title}
        aria-pressed={active}
        onClick={onClick}
        className={`flex min-h-10 w-full items-center justify-between gap-3 whitespace-nowrap rounded-sm px-3 text-left text-sm ${active ? "bg-selected font-semibold text-selected-text" : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
      >
        <span>{label}</span>
        <span className="tabular-nums text-xs">{n}</span>
      </button>
    </li>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm text-ink-2">
      {label}
      <div className="mt-1">{children}</div>
    </label>
  );
}
const inputCls = "h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm text-ink";

function NewContactDialog({ open, onClose, contacts, onSave, onOpenExisting, now }: { open: boolean; onClose: () => void; contacts: Contact[]; onSave: (c: Contact) => void; onOpenExisting: (id: string) => void; now: number }) {
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [type, setType] = React.useState<ContactType>("buyer");
  const [source, setSource] = React.useState("");
  const [err, setErr] = React.useState<string | null>(null);
  const e = normEmail(email);
  const p = normPhone(phone);
  const dups = findDuplicates({ emails: e ? [e] : [], phones: p ? [p] : [], externalId: null }, contacts);
  function save() {
    if (!name.trim()) return setErr("Enter a name.");
    if (email.trim() && !e) return setErr("That email doesn't look valid.");
    if (phone.trim() && !p) return setErr("Enter a 10-digit US phone number.");
    if (dups.length) return setErr("This looks like an existing contact — open it instead.");
    onSave(newContact({ name, emails: e ? [e] : [], phones: p ? [p] : [], type, source: source.trim() || "Manual entry" }, now, ME, uid()));
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New contact"
      description="Only what you need to work together. Consent starts as unknown until you record it."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save contact</Button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name"><input data-autofocus className={inputCls} value={name} onChange={(x) => setName(x.target.value)} /></Field>
        <Field label="Type">
          <select className={inputCls} value={type} onChange={(x) => setType(x.target.value as ContactType)}>
            {(Object.keys(CONTACT_TYPE_LABEL) as ContactType[]).map((t) => <option key={t} value={t}>{CONTACT_TYPE_LABEL[t]}</option>)}
          </select>
        </Field>
        <Field label="Email"><input type="email" className={inputCls} value={email} onChange={(x) => setEmail(x.target.value)} /></Field>
        <Field label="Phone"><input type="tel" className={inputCls} value={phone} onChange={(x) => setPhone(x.target.value)} /></Field>
        <Field label="Lead source (optional)"><input className={inputCls} value={source} onChange={(x) => setSource(x.target.value)} placeholder="e.g. Open house, referral" /></Field>
      </div>
      {dups.length ? (
        <div className="mt-3 rounded-sm bg-review-soft px-3 py-2 text-sm text-review" role="alert">
          Possible duplicate:{" "}
          {dups.map((d) => {
            const o = contacts.find((c) => c.id === d.contactId);
            return (
              <button key={d.contactId} type="button" className="font-semibold underline" onClick={() => onOpenExisting(d.contactId)}>
                {o?.name} ({d.reason.toLowerCase()})
              </button>
            );
          })}
        </div>
      ) : null}
      {err ? <p className="mt-2 text-sm text-fail" role="alert">{err}</p> : null}
    </Dialog>
  );
}

const MAX_FILE = 2 * 1024 * 1024;

function ImportDialog({ open, onClose, contacts, onImport, now }: { open: boolean; onClose: () => void; contacts: Contact[]; onImport: (p: ImportPlan) => void; now: number }) {
  const [rows, setRows] = React.useState<string[][] | null>(null);
  const [fileName, setFileName] = React.useState("");
  const [mapping, setMapping] = React.useState<ImportField[]>([]);
  const [err, setErr] = React.useState<string | null>(null);
  const plan = React.useMemo(
    () => (rows ? planImport(rows, mapping, contacts, { at: now, by: ME, fileName, idFor: () => uid() }) : null),
    // ids are generated per plan; recompute only when inputs change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, mapping, contacts, fileName],
  );
  async function onFile(f: File | undefined) {
    setErr(null);
    if (!f) return;
    if (f.size > MAX_FILE) return setErr("That file is larger than 2 MB. Split it and import in parts.");
    if (!/\.csv$/i.test(f.name) && f.type !== "text/csv") return setErr("Choose a .csv file.");
    const text = await f.text();
    const r = parseCsv(text);
    if (r.length < 2) return setErr("The file needs a header row and at least one contact.");
    setRows(r);
    setFileName(f.name.slice(0, 120));
    setMapping(guessMapping(r[0]));
  }
  return (
    <Dialog
      open={open}
      onClose={onClose}
      variant="drawer"
      title="Import contacts from CSV"
      description="Export from Follow Up Boss, Lofty or a spreadsheet, then check the column matching. Nothing is imported until you confirm, and duplicates are skipped."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={!plan || plan.create.length === 0} onClick={() => plan && onImport(plan)}>
            Import {plan?.create.length ?? 0}
          </Button>
        </div>
      }
    >
      <input type="file" accept=".csv,text/csv" aria-label="CSV file" onChange={(e) => onFile(e.target.files?.[0])} className="block w-full text-sm" />
      {err ? <p className="mt-2 text-sm text-fail" role="alert">{err}</p> : null}
      {rows ? (
        <>
          <h3 className="mt-4 text-sm font-semibold text-ink">Match columns</h3>
          <div className="mt-2 space-y-2">
            {rows[0].map((h, i) => (
              <label key={i} className="flex items-center gap-2 text-sm">
                <span className="w-36 truncate text-ink-2" title={h}>{h || `Column ${i + 1}`}</span>
                <select
                  aria-label={`Field for column ${h || i + 1}`}
                  value={mapping[i]}
                  onChange={(e) => setMapping((m) => m.map((x, j) => (j === i ? (e.target.value as ImportField) : x)))}
                  className="h-9 flex-1 rounded-sm border border-line-strong bg-surface px-2 text-sm"
                >
                  {(Object.keys(IMPORT_FIELD_LABEL) as ImportField[]).map((f) => <option key={f} value={f}>{IMPORT_FIELD_LABEL[f]}</option>)}
                </select>
              </label>
            ))}
          </div>
          {plan ? (
            <div className="mt-4 rounded-lg border border-line bg-surface-2 p-3 text-sm" data-import-summary>
              <p className="font-semibold text-ink">
                {plan.total} rows · {plan.create.length} new · {plan.duplicates.length} duplicate · {plan.errors.length} with errors
              </p>
              {plan.errors.length ? (
                <ul className="mt-2 max-h-40 list-disc overflow-auto pl-5 text-fail">
                  {plan.errors.slice(0, 50).map((e) => <li key={`${e.row}-${e.reason}`}>{e.row ? `Row ${e.row}: ` : ""}{e.reason}</li>)}
                </ul>
              ) : null}
              {plan.duplicates.length ? (
                <ul className="mt-2 max-h-32 list-disc overflow-auto pl-5 text-ink-2">
                  {plan.duplicates.slice(0, 50).map((d) => <li key={d.row}>Row {d.row}: {d.name} — {d.matches[0].reason.toLowerCase()}, skipped</li>)}
                </ul>
              ) : null}
            </div>
          ) : null}
        </>
      ) : null}
    </Dialog>
  );
}

const CHANNEL_LABEL: Record<Channel, string> = { email: "Email", sms: "Text", call: "Phone call" };
const LOG_KINDS: ContactActivity["kind"][] = ["call", "email", "text", "meeting", "note"];

function ContactDrawer({
  c,
  all,
  now,
  agentName,
  workspaceName,
  onClose,
  onChange,
  onMerge,
}: {
  c: Contact;
  all: Contact[];
  now: number;
  agentName: string;
  workspaceName: string | null;
  onClose: () => void;
  onChange: (c: Contact) => void;
  onMerge: (result: Contact, dropId: string) => void;
}) {
  const [kind, setKind] = React.useState<ContactActivity["kind"]>("call");
  const [text, setText] = React.useState("");
  const [purpose, setPurpose] = React.useState<DraftPurpose>("check_in");
  const [copied, setCopied] = React.useState(false);
  const [mergeWith, setMergeWith] = React.useState<string | null>(null);
  const dups = findDuplicates(c, all, c.id);
  const draft = draftFollowUp(c, purpose, agentName);
  const preview = mergeWith ? mergePreview(c, all.find((x) => x.id === mergeWith)!, now, ME) : null;

  return (
    <Dialog open onClose={onClose} variant="drawer" title={c.name} description={`${CONTACT_TYPE_LABEL[c.type]} · added ${fmtDate(c.createdAt)}${c.source ? ` · ${c.source}` : ""}`}>
      <div className="space-y-5 text-sm">
        {dups.length ? (
          <div className="rounded-sm bg-review-soft px-3 py-2 text-review">
            Possible duplicate of {dups.map((d) => all.find((x) => x.id === d.contactId)?.name).join(", ")}.{" "}
            <button type="button" className="font-semibold underline" onClick={() => setMergeWith(dups[0].contactId)}>Review merge</button>
          </div>
        ) : null}
        {preview ? (
          <div className="rounded-lg border border-line p-3">
            <p className="font-semibold text-ink">Merge {preview.drop.name} into {c.name}?</p>
            <ul className="mt-1 list-disc pl-5 text-ink-2">{preview.changes.length ? preview.changes.map((x) => <li key={x}>{x}</li>) : <li>No new details to add.</li>}</ul>
            <div className="mt-2 flex gap-2">
              <Button size="sm" onClick={() => { onMerge(preview.result, preview.drop.id); setMergeWith(null); }}>Merge</Button>
              <Button size="sm" variant="ghost" onClick={() => setMergeWith(null)}>Cancel</Button>
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Stage">
            <select className={inputCls} value={c.stage} onChange={(e) => onChange(setStage(c, e.target.value as Stage, Date.now(), ME))}>
              {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
            </select>
          </Field>
          <Field label="Next follow-up">
            <input
              type="date"
              className={inputCls}
              value={c.followUpAt ? new Date(c.followUpAt).toISOString().slice(0, 10) : ""}
              onChange={(e) => onChange({ ...c, followUpAt: e.target.value ? new Date(`${e.target.value}T09:00`).getTime() : null, updatedAt: Date.now() })}
            />
          </Field>
        </div>
        <div>
          <p className="text-ink-2">Email {c.emails.length ? c.emails.join(", ") : "—"} · Phone {c.phones.length ? c.phones.map(formatPhone).join(", ") : "—"}</p>
          {c.workspaceId ? (
            <Link href={`/workspace/${c.workspaceId}`} className="mt-1 inline-flex min-h-10 items-center font-medium text-action hover:underline">
              Open shared workspace{workspaceName ? ` · ${workspaceName}` : ""} →
            </Link>
          ) : null}
        </div>

        <fieldset>
          <legend className="font-semibold text-ink">Contact consent</legend>
          <p className="text-xs text-muted">Record only what the person told you. Revasa won&apos;t send anything on its own.</p>
          <div className="mt-2 space-y-2">
            {(["email", "sms", "call"] as Channel[]).map((ch) => (
              <div key={ch} className="flex flex-wrap items-center gap-2">
                <span className="w-24 text-ink-2">{CHANNEL_LABEL[ch]}</span>
                {(["granted", "denied", "unknown"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    aria-pressed={c.consent[ch].status === st}
                    onClick={() =>
                      onChange(
                        logActivity(
                          { ...c, consent: { ...c.consent, [ch]: st === "unknown" ? { status: "unknown", at: null, source: null } : { status: st, at: Date.now(), source: "Recorded by agent" } } },
                          "note",
                          `${CHANNEL_LABEL[ch]} consent set to ${CONSENT_TEXT[st].toLowerCase()}`,
                          Date.now(),
                          ME,
                        ),
                      )
                    }
                    className={`min-h-9 rounded-sm border px-2.5 text-xs ${c.consent[ch].status === st ? "border-action bg-selected text-selected-text" : "border-line text-ink-2 hover:border-line-strong"}`}
                  >
                    {CONSENT_TEXT[st]}
                  </button>
                ))}
                {c.consent[ch].at ? <span className="text-xs text-muted">{fmtDate(c.consent[ch].at)} · {c.consent[ch].source}</span> : null}
              </div>
            ))}
          </div>
        </fieldset>

        <div>
          <p className="font-semibold text-ink">Log contact</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <select aria-label="Activity type" className="h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm" value={kind} onChange={(e) => setKind(e.target.value as ContactActivity["kind"])}>
              {LOG_KINDS.map((k) => <option key={k} value={k}>{k[0].toUpperCase() + k.slice(1)}</option>)}
            </select>
            <input aria-label="What happened" className="h-10 min-w-[10rem] flex-1 rounded-sm border border-line-strong bg-surface px-3 text-sm" value={text} onChange={(e) => setText(e.target.value)} placeholder="What happened?" />
            <Button
              size="sm"
              disabled={!text.trim()}
              onClick={() => {
                onChange(logActivity(c, kind, text.trim(), Date.now(), ME));
                setText("");
              }}
            >
              Log
            </Button>
          </div>
        </div>

        <div>
          <p className="font-semibold text-ink">Draft a follow-up</p>
          <p className="text-xs text-muted">Template draft from this contact&apos;s record — not AI, not sent. Copy it into your email or text app and edit before sending.</p>
          <select aria-label="Draft purpose" className="mt-2 h-10 rounded-sm border border-line-strong bg-surface px-2 text-sm" value={purpose} onChange={(e) => setPurpose(e.target.value as DraftPurpose)}>
            {(Object.keys(DRAFT_LABEL) as DraftPurpose[]).filter((p) => p !== "verification").map((p) => <option key={p} value={p}>{DRAFT_LABEL[p]}</option>)}
          </select>
          <pre className="mt-2 whitespace-pre-wrap rounded-sm border border-line bg-surface-2 p-3 font-sans text-sm text-ink" data-draft>{`Subject: ${draft.subject}\n\n${draft.body}`}</pre>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 2000);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy draft"}
          </Button>
          {c.consent.email.status === "denied" ? <p className="mt-1 text-xs text-fail">This contact said no to email.</p> : null}
        </div>

        <div>
          <p className="font-semibold text-ink">Timeline</p>
          <ol className="mt-2 space-y-2 border-l border-line pl-4">
            {[...c.activity].reverse().map((a) => (
              <li key={a.id}>
                <p className="text-ink">{a.text}</p>
                <p className="text-xs text-muted">{a.kind} · {new Date(a.at).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {a.by}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Dialog>
  );
}
