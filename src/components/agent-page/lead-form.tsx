"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { CONSENT_TEXT } from "@/domain/leads";

export function LeadForm({ slug, demo }: { slug: string; demo: boolean }) {
  const [f, setF] = React.useState({ name: "", email: "", phone: "", message: "", website: "" });
  const [consent, setConsent] = React.useState(false);
  const [state, setState] = React.useState<{ kind: "idle" | "sending" | "sent" | "error"; msg?: string }>({ kind: "idle" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (demo) return setState({ kind: "error", msg: "This is a demo page — nothing was sent." });
    setState({ kind: "sending" });
    const r = await fetch("/api/leads", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug, ...f, consent }) });
    const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    setState(r.ok && j.ok ? { kind: "sent" } : { kind: "error", msg: j.error ?? "Something went wrong." });
  }

  if (state.kind === "sent") return <p className="mt-4 rounded-lg bg-sage-soft px-4 py-3 text-sm text-forest">Thanks — your request was received. The agent will reach out.</p>;

  const input = "mt-1 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm";
  return (
    <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
      <label className="block text-sm text-ink">Name<input required value={f.name} onChange={set("name")} className={input} autoComplete="name" /></label>
      <label className="block text-sm text-ink">Email<input required type="email" value={f.email} onChange={set("email")} className={input} autoComplete="email" /></label>
      <label className="block text-sm text-ink">Phone (optional)<input value={f.phone} onChange={set("phone")} className={input} autoComplete="tel" /></label>
      <label className="block text-sm text-ink">What matters most? (optional)<textarea value={f.message} onChange={set("message")} rows={3} className={input} placeholder="e.g. 4 bedrooms in Cary, primary on the main level" /></label>
      {/* Honeypot: hidden from people, tempting to bots. */}
      <div aria-hidden="true" className="absolute left-[-9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set("website")} /></label>
      </div>
      <label className="flex items-start gap-2 text-sm text-ink-2">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1" required />
        {CONSENT_TEXT}
      </label>
      {state.kind === "error" ? <p className="text-sm text-concern" role="alert">{state.msg}</p> : null}
      <Button type="submit" disabled={!consent || !f.name.trim() || !f.email.trim() || state.kind === "sending"}>
        {state.kind === "sending" ? "Sending…" : "Send to agent"}
      </Button>
    </form>
  );
}
