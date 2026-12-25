"use client";

import { priceShort, countShort } from "@/domain/money";
import * as React from "react";
import { Search } from "lucide-react";
import type { Property } from "@/domain/property";
import type { Workspace } from "@/domain/workspace";
import { normalizeAddress, type AddHomeInput, safeExternalUrl } from "@/domain/shared-workspace";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * Add a home two ways: from the listings this app can show (authorized inventory),
 * or by address for a home found elsewhere. A pasted link is stored only as a
 * reference — nothing is fetched, scraped or copied from it.
 */
export function AddHomeDialog(props: Parameters<typeof AddHomeInner>[0]) {
  // Mounted only while open, so every opening starts with a clean form.
  return props.open ? <AddHomeInner {...props} /> : null;
}

function AddHomeInner({
  open,
  onClose,
  ws,
  catalog,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  ws: Workspace;
  catalog: Property[];
  onAdd: (input: AddHomeInput) => Promise<{ error?: string; propertyId?: string; status?: "added" | "existing" }>;
}) {
  const [tab, setTab] = React.useState<"search" | "address">("search");
  const [q, setQ] = React.useState("");
  const [note, setNote] = React.useState("");
  const [addr, setAddr] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [beds, setBeds] = React.useState("");
  const [baths, setBaths] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);


  const inWs = new Set(ws.sharedHomes.map((h) => h.propertyId));
  const term = q.trim().toLowerCase();
  const results = catalog
    .filter(
      (p) =>
        !term ||
        `${p.address.line1} ${p.address.city} ${p.address.neighborhood} ${p.address.zip}`.toLowerCase().includes(term) ||
        // MLS number: licensed MLS listings carry it as the last part of their id.
        (p.source === "mls" && p.id.toLowerCase().endsWith(`-${term.replace(/^#/, "")}`)),
    )
    .slice(0, 8);

  async function submit(input: AddHomeInput) {
    setBusy(true);
    setError(null);
    const r = await onAdd(input);
    setBusy(false);
    if (r.error) setError(r.error);
    else onClose();
  }

  const num = (s: string) => (s.trim() === "" ? undefined : Number(s.replace(/[$,]/g, "")));
  // If a typed address matches a listing we can show, use that listing instead.
  const typedMatch = addr.trim().length > 5 ? catalog.find((p) => normalizeAddress(`${p.address.line1} ${p.address.city}`).startsWith(normalizeAddress(addr).split(" ").slice(0, 3).join(" "))) : undefined;

  return (
    <Dialog open={open} onClose={onClose} title="Add a home" description="Everyone in this workspace will see it and can respond." variant="sheet">
      <div role="tablist" aria-label="How to add" className="mb-4 inline-flex rounded-sm border border-line bg-surface-2 p-0.5">
        {(
          [
            ["search", "From listings"],
            ["address", "By address"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn("min-h-10 rounded-[6px] px-3 text-sm font-medium", tab === k ? "bg-surface text-ink shadow-xs" : "text-ink-2")}
          >
            {l}
          </button>
        ))}
      </div>

      <label className="mb-3 block text-sm">
        <span className="font-medium text-ink">Why this one? (optional)</span>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="e.g. Big yard, close to school" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm" />
      </label>

      {tab === "search" ? (
        <div>
          <label className="relative block">
            <span className="sr-only">Search listings</span>
            <Search size={17} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input data-autofocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Street, city, ZIP or MLS #" className="h-11 w-full rounded-sm border border-line-strong bg-surface pl-10 pr-3 text-sm" />
          </label>
          <ul className="mt-3 space-y-1.5" aria-live="polite">
            {results.length === 0 ? <li className="py-4 text-center text-sm text-ink-2">No listings match. Try “By address” for a home found elsewhere.</li> : null}
            {results.map((p) => {
              const already = inWs.has(p.id);
              return (
                <li key={p.id} className="flex items-center justify-between gap-3 rounded-sm border border-line px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{p.address.line1}</p>
                    <p className="truncate text-xs text-ink-2">
                      {p.address.city} · {priceShort(p)} · {countShort(p.beds, p)} bd · {countShort(p.baths, p)} ba
                    </p>
                  </div>
                  <Button size="sm" variant={already ? "secondary" : "primary"} disabled={busy} onClick={() => submit({ kind: "catalog", propertyId: p.id, note })}>
                    {already ? "Open" : "Add"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit({
              kind: "external",
              note,
              matchedPropertyId: undefined,
              listing: { address: addr, url: url || undefined, price: num(price), beds: num(beds), baths: num(baths) },
            });
          }}
          className="space-y-3"
        >
          <label className="block text-sm">
            <span className="font-medium text-ink">Street address</span>
            <input required minLength={5} value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="123 Main St, Cary, NC" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm" />
          </label>
          {typedMatch && !inWs.has(typedMatch.id) ? (
            <p className="rounded-sm bg-estimated-soft px-3 py-2 text-sm text-estimated">
              This may be {typedMatch.address.line1}, {typedMatch.address.city}, which we can show with full details.{" "}
              <button type="button" className="font-semibold underline" onClick={() => submit({ kind: "catalog", propertyId: typedMatch.id, note })}>
                Add that listing instead
              </button>
            </p>
          ) : null}
          <label className="block text-sm">
            <span className="font-medium text-ink">Link where you saw it (optional)</span>
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm" />
            {url.trim() && !safeExternalUrl(url) ? (
              <span className="mt-1 block text-xs text-concern" role="alert">
                This link can&apos;t be saved. Use a public web address starting with https:// (no private or local addresses).
              </span>
            ) : (
              <span className="mt-1 block text-xs text-muted">Saved as a reference only. We don&apos;t copy photos or details from other sites.</span>
            )}
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label className="text-sm">
              <span className="font-medium text-ink">Price</span>
              <input inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Optional" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm" />
            </label>
            <label className="text-sm">
              <span className="font-medium text-ink">Beds</span>
              <input inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value)} placeholder="Optional" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm" />
            </label>
            <label className="text-sm">
              <span className="font-medium text-ink">Baths</span>
              <input inputMode="decimal" value={baths} onChange={(e) => setBaths(e.target.value)} placeholder="Optional" className="mt-1 h-11 w-full rounded-sm border border-line-strong bg-surface px-2 text-sm" />
            </label>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={busy || addr.trim().length < 5}>
              Add home
            </Button>
          </div>
        </form>
      )}
      {error ? (
        <p role="alert" className="mt-3 text-sm text-fail">
          {error}
        </p>
      ) : null}
    </Dialog>
  );
}
