"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { FIELD_BY_KEY } from "@/domain/criteria";
import type { FieldKey } from "@/domain/evidence";
import { METHOD_LABEL, validateVerificationValue, type VerificationMethod } from "@/domain/verification";

/**
 * Record a verified (or listing-agent-reported) fact with provenance. Appends to
 * the audit log — nothing is overwritten; disagreements surface as conflicts.
 */
export function VerifyForm({ propertyId, field, onDone }: { propertyId: string; field: FieldKey; onDone?: () => void }) {
  const { addVerification, realtorProfile, role } = useUserState();
  const def = FIELD_BY_KEY[field];
  const [value, setValue] = React.useState<string>("");
  const [method, setMethod] = React.useState<VerificationMethod>("listing_agent");
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const id = React.useId();

  function save() {
    const v = validateVerificationValue(field, value);
    if (!v.ok) return setError(v.error);
    addVerification({
      id: `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      propertyId,
      field,
      value: v.value,
      method,
      by: realtorProfile?.name || (role === "realtor" ? "Agent" : "Buyer"),
      at: Date.now(),
      note: note.trim().slice(0, 300) || undefined,
    });
    setValue("");
    setNote("");
    setError(null);
    onDone?.();
  }

  return (
    <div className="space-y-2 rounded-lg border border-line bg-surface-2 p-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-ink-2" htmlFor={`${id}-v`}>
          {def?.label ?? field}
          <div className="mt-1">
            {def?.kind === "bool" ? (
              <select id={`${id}-v`} value={value} onChange={(e) => setValue(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
                <option value="">Choose…</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            ) : def?.options ? (
              <select id={`${id}-v`} value={value} onChange={(e) => setValue(e.target.value)} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
                <option value="">Choose…</option>
                {def.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <input id={`${id}-v`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} className="w-28 rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" />
            )}
          </div>
        </label>
        <label className="text-xs text-ink-2" htmlFor={`${id}-m`}>
          How do you know?
          <div className="mt-1">
            <select id={`${id}-m`} value={method} onChange={(e) => setMethod(e.target.value as VerificationMethod)} className="rounded-lg border border-line bg-surface px-2 py-1.5 text-sm">
              {(Object.keys(METHOD_LABEL) as VerificationMethod[]).filter((m) => m !== "orientation_studio" || field === "facing" || field === "entrance").map((m) => (
                <option key={m} value={m}>{METHOD_LABEL[m]}</option>
              ))}
            </select>
          </div>
        </label>
        <label className="min-w-[12rem] flex-1 text-xs text-ink-2" htmlFor={`${id}-n`}>
          Note (optional)
          <input id={`${id}-n`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. email from listing agent 12/18" className="mt-1 w-full rounded-lg border border-line bg-surface px-2 py-1.5 text-sm" />
        </label>
        <Button size="sm" onClick={save}>Record</Button>
      </div>
      <p className="text-xs text-muted">
        {method === "listing_agent"
          ? "Recorded as reported by the listing agent — not independently verified. If it disagrees with the MLS, it stays flagged."
          : "Recorded as confirmed by you, with date and method kept in the audit trail."}
      </p>
      {error ? <p className="text-xs text-concern">{error}</p> : null}
    </div>
  );
}
