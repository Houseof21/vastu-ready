"use client";

import * as React from "react";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { CSV_TEMPLATES, importBuilderCsv, type ImportResult } from "@/domain/builder-import";
import { saveTeamInventory, useBuilderInventory } from "@/lib/builder-inventory";
import { useNow } from "@/lib/use-matches";
import { Button } from "@/components/ui/button";
import { ErrorState, PageHeader } from "@/components/ui/status";

const FILES = [
  { key: "plans", label: "Floor plans", hint: "plan_id, builder, name, base_price, beds, baths, sqft, stories, primary_level, bedrooms_main, garage_spaces" },
  { key: "lots", label: "Lots", hint: "lot_id, community, city, lot_number, premium, status, frontage" },
  { key: "compat", label: "Lot × plan compatibility (optional)", hint: "lot_id, plan_id, buildable (confirmed / not_buildable / unknown), installed_facing" },
] as const;
type Key = (typeof FILES)[number]["key"];

/**
 * Builder inventory import (partner portal). Builders' own CSVs only — no scraping.
 * Every row is validated; problems are listed by file and row. Facing for a plan on a
 * lot is used only when the builder confirms that combination.
 */
export default function BuildersPage() {
  const { setBuilderCsv, builderCsv } = useUserState();
  const { user, configured } = useAuth();
  const now = useNow();
  const current = useBuilderInventory(now);
  const [text, setText] = React.useState<Record<Key, string>>({ plans: "", lots: "", compat: "" });
  const [source, setSource] = React.useState("");
  const [preview, setPreview] = React.useState<ImportResult | null>(null);
  const [msg, setMsg] = React.useState<string | null>(null);
  const [err, setErr] = React.useState<string | null>(null);

  async function readFile(k: Key, f: File | undefined) {
    if (!f) return;
    if (f.size > 4_000_000) return setErr("That file is over 4 MB.");
    const t = await f.text();
    setText((x) => ({ ...x, [k]: t }));
    setPreview(null);
  }

  return (
    <div className="container-page max-w-4xl py-6">
      <PageHeader
        title="Builder inventory"
        description="Import a builder's plans, lots and buildability as CSV. New construction search uses it, with facing only where the builder confirmed it."
      />
      <p className="mt-3 text-sm text-ink-2">
        In use now:{" "}
        <span className="font-medium text-ink">
          {current.kind === "demo" ? "fictional demo inventory" : `${current.inventory.source} (${current.kind === "team" ? "shared with your team" : "this device"})`}
        </span>{" "}
        · {current.inventory.plans.length} plans · {current.inventory.lots.length} lots ·{" "}
        <Link href="/new-construction" className="font-medium text-action hover:underline">Open New construction</Link>
      </p>

      <section className="mt-6 space-y-4 rounded-lg border border-line bg-surface p-4 md:p-5" aria-label="Import">
        <label className="block text-sm">
          <span className="font-medium text-ink">Source name</span>
          <input value={source} onChange={(e) => setSource(e.target.value)} maxLength={200} placeholder="e.g. Example Homes price sheet, Jan 2027" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm" />
        </label>
        {FILES.map((f) => (
          <div key={f.key} className="rounded-sm border border-line-2 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-ink">{f.label}</p>
              <a download={`${f.key}-template.csv`} href={`data:text/csv;charset=utf-8,${encodeURIComponent(CSV_TEMPLATES[f.key])}`} className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-action hover:underline">
                <Download size={14} aria-hidden /> Template
              </a>
            </div>
            <p className="text-xs text-muted">Columns: {f.hint}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-9">
                <Upload size={15} aria-hidden /> Choose CSV
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void readFile(f.key, e.target.files?.[0])} />
              </label>
              <span className="text-xs text-ink-2">{text[f.key] ? `${text[f.key].split(/\r?\n/).filter(Boolean).length - 1} rows loaded` : "No file"}</span>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={!text.plans || !text.lots}
            onClick={() => {
              setMsg(null);
              setPreview(importBuilderCsv(text, Date.now(), source.trim() || "Builder CSV"));
            }}
          >
            Check files
          </Button>
          {preview && preview.counts.plans && preview.counts.lots ? (
            <Button
              size="sm"
              onClick={async () => {
                const csv = { ...text, source: source.trim() || "Builder CSV", importedAt: Date.now() };
                setBuilderCsv(csv);
                let m = "Saved on this device.";
                if (configured && user) {
                  const e = await saveTeamInventory(csv);
                  m = e ? `Saved on this device. Not shared with your team: ${e}` : "Saved and shared with your team.";
                }
                setMsg(m);
              }}
            >
              Use this inventory
            </Button>
          ) : null}
          {builderCsv ? (
            <Button size="sm" variant="ghost" onClick={() => setBuilderCsv(null)}>
              Remove this device&apos;s import
            </Button>
          ) : null}
        </div>
        {err ? <ErrorState body={err} /> : null}
        {msg ? <p role="status" className="text-sm text-confirmed">{msg}</p> : null}
      </section>

      {preview ? (
        <section className="mt-6" aria-label="Check results">
          <h2 className="text-base font-semibold text-ink">Check results</h2>
          <p className="mt-1 text-sm text-ink-2">
            Accepted: {preview.counts.plans} plans · {preview.counts.lots} lots · {preview.counts.compat} lot/plan pairs. {preview.issues.length ? `${preview.issues.length} rows need fixing and were skipped.` : "No problems found."}
          </p>
          {preview.issues.length ? (
            <ul className="mt-3 divide-y divide-line-2 rounded-lg border border-line bg-surface text-sm">
              {preview.issues.slice(0, 200).map((i, n) => (
                <li key={n} className="px-4 py-2">
                  <span className="font-medium text-ink">{FILES.find((f) => f.key === i.file)?.label} · row {i.row}:</span> <span className="text-fail">{i.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
