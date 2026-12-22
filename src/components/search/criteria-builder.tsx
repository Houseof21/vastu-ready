"use client";

import * as React from "react";
import { ChevronDown, Sparkles, X, RotateCcw, AlertTriangle, Info } from "lucide-react";
import { Card, CardBody, Eyebrow, Badge } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import {
  FIELD_CATALOG,
  GROUP_LABEL,
  activeRules,
  describeRule,
  emptyCriteria,
  ruleId,
  validateCriteria,
  type CriterionRule,
  type FieldDef,
  type FieldGroup,
  type RuleMode,
  type SearchCriteria,
} from "@/domain/criteria";
import { parseSearchText, applyClarification, type Clarification } from "@/domain/nl-search";
import type { FieldKey } from "@/domain/evidence";

/**
 * Dream Home Search Builder — one reusable UI over the shared criteria model.
 * Quick text → editable chips; grouped advanced rules with progressive
 * disclosure; Required / Preferred / Avoid / No preference per criterion.
 * Vastu is an opt-in section: off = no Vastu rules at all.
 */

type Mode = RuleMode | "none";

const MODE_LABEL: Record<Mode, string> = { none: "No preference", required: "Required", preferred: "Preferred", avoid: "Avoid" };
// "vastu" has no fields of its own today (facing/entrance live under Orientation).
const GROUPS: FieldGroup[] = ["essentials", "layout", "features", "location", "orientation", "affordability"];

function ruleFor(c: SearchCriteria, f: FieldKey) {
  return c.rules.find((r) => r.field === f);
}

function defaultTest(def: FieldDef): CriterionRule["test"] {
  if (def.kind === "bool") return { kind: "bool" };
  if (def.kind === "enum" || def.kind === "text") return { kind: "oneOf", values: [] };
  return { kind: "range", min: null, max: null };
}

export function CriteriaBuilder({
  value,
  onChange,
  resultCount,
  hideVastu = false,
  defaultOpen = ["essentials"],
}: {
  value: SearchCriteria;
  onChange: (c: SearchCriteria) => void;
  /** Optional live count shown next to the summary (e.g. confirmed + potential). */
  resultCount?: { confirmed: number; potential: number } | null;
  /** Conventional agents can hide the Vastu section entirely. */
  hideVastu?: boolean;
  defaultOpen?: FieldGroup[];
}) {
  const [open, setOpen] = React.useState<Set<FieldGroup>>(() => new Set(defaultOpen));
  const [text, setText] = React.useState("");
  const [pending, setPending] = React.useState<Clarification[]>([]);
  const [notes, setNotes] = React.useState<string[]>([]);
  const issues = React.useMemo(() => validateCriteria(value), [value]);
  const chips = activeRules(value);

  function setRule(field: FieldKey, next: CriterionRule | null) {
    const others = value.rules.filter((r) => r.field !== field);
    onChange({ ...value, rules: next ? [...others, next] : others });
  }

  function setMode(def: FieldDef, mode: Mode) {
    const cur = ruleFor(value, def.key);
    if (mode === "none") return setRule(def.key, null);
    setRule(def.key, {
      id: cur?.id ?? ruleId(def.key),
      field: def.key,
      mode,
      test: cur?.test ?? defaultTest(def),
      ...(cur?.weight ? { weight: cur.weight } : {}),
      ...(mode === "avoid" ? { avoidHard: cur?.avoidHard ?? true } : {}),
    });
  }

  function applyText() {
    const parsed = parseSearchText(text, `nl${Date.now().toString(36)}`);
    // Parsed rules replace same-field rules; everything stays editable.
    const fields = new Set(parsed.criteria.rules.map((r) => r.field));
    onChange({
      ...value,
      vastuEnabled: value.vastuEnabled || parsed.criteria.vastuEnabled,
      activityWindowHours: parsed.criteria.activityWindowHours ?? value.activityWindowHours,
      rules: [...value.rules.filter((r) => !fields.has(r.field)), ...parsed.criteria.rules],
    });
    setPending(parsed.clarifications);
    setNotes(parsed.unsupported);
    if (parsed.criteria.rules.some((r) => FIELD_CATALOG.find((f) => f.key === r.field)?.group === "layout")) {
      setOpen((s) => new Set([...s, "layout"]));
    }
  }

  function resolve(cl: Clarification, idx: number) {
    onChange(applyClarification(value, cl.options[idx].apply));
    setPending((p) => p.filter((x) => x.id !== cl.id));
  }

  return (
    <div className="space-y-4">
      {/* Quick search */}
      <Card>
        <CardBody>
          <label htmlFor="nl-search" className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <Sparkles size={15} className="text-forest" aria-hidden /> Describe the home
          </label>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              id="nl-search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && text.trim() && applyText()}
              placeholder="e.g. Under $850k in Cary or Apex, 4+ bedrooms, primary on main level, 3-car garage"
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm"
            />
            <Button size="sm" onClick={applyText} disabled={!text.trim()}>Turn into filters</Button>
          </div>
          <p className="mt-1.5 text-xs text-muted">We turn your words into filters you can edit — nothing ambiguous is applied without asking.</p>

          {pending.map((cl) => (
            <div key={cl.id} className="mt-3 rounded-lg border border-[color:var(--color-caution-soft)] bg-caution-soft/40 px-3 py-2.5" role="group" aria-label="Clarify">
              <p className="text-sm font-medium text-ink">{cl.question}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {cl.options.map((o, i) => (
                  <Button key={o.label} size="sm" variant="secondary" onClick={() => resolve(cl, i)}>{o.label}</Button>
                ))}
                <Button size="sm" variant="ghost" onClick={() => setPending((p) => p.filter((x) => x.id !== cl.id))}>Skip</Button>
              </div>
            </div>
          ))}
          {notes.length ? (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-2">
              <Info size={13} className="mt-0.5 shrink-0" aria-hidden /> Not filterable here — check manually: {notes.join("; ")}.
            </p>
          ) : null}
        </CardBody>
      </Card>

      {/* Active criteria summary */}
      <Card>
        <CardBody>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Eyebrow>Your criteria</Eyebrow>
            <div className="flex items-center gap-2">
              {resultCount ? (
                <span className="text-sm text-ink-2" aria-live="polite">
                  <span className="font-semibold text-ink">{resultCount.confirmed}</span> confirmed ·{" "}
                  <span className="font-semibold text-ink">{resultCount.potential}</span> need verification
                </span>
              ) : null}
              {chips.length || value.activityWindowHours ? (
                <Button size="sm" variant="ghost" onClick={() => onChange({ ...emptyCriteria(), vastuEnabled: value.vastuEnabled })}>
                  <RotateCcw size={13} /> Reset
                </Button>
              ) : null}
            </div>
          </div>
          {chips.length || value.activityWindowHours ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {chips.map((r) => (
                <li key={r.id}>
                  <span className={`inline-flex items-center gap-1 rounded-pill border px-2.5 py-1 text-xs ${r.mode === "required" ? "border-forest bg-sage-soft text-forest" : r.mode === "avoid" ? "border-[color:var(--color-concern-soft)] bg-concern-soft text-concern" : "border-line bg-surface-2 text-ink-2"}`}>
                    <span className="font-semibold">{MODE_LABEL[r.mode]}:</span> {describeRule(r).replace(/^(Prefer |No: |Rather not: )/, "")}
                    <button aria-label={`Remove ${describeRule(r)}`} onClick={() => setRule(r.field, null)} className="ml-0.5 rounded hover:bg-black/5">
                      <X size={12} />
                    </button>
                  </span>
                </li>
              ))}
              {value.activityWindowHours ? (
                <li>
                  <span className="inline-flex items-center gap-1 rounded-pill border border-forest bg-sage-soft px-2.5 py-1 text-xs text-forest">
                    Listed in last {value.activityWindowHours}h
                    <button aria-label="Remove listing window" onClick={() => onChange({ ...value, activityWindowHours: null })}><X size={12} /></button>
                  </span>
                </li>
              ) : null}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted">No filters yet — every available home is shown.</p>
          )}
          {issues.length ? (
            <ul className="mt-3 space-y-1">
              {issues.map((i, k) => (
                <li key={k} className={`flex items-start gap-1.5 text-xs ${i.level === "error" ? "text-concern" : "text-ink-2"}`}>
                  <AlertTriangle size={13} className="mt-0.5 shrink-0" aria-hidden /> {i.level === "error" ? "Fix before saving: " : ""}{i.message}
                </li>
              ))}
            </ul>
          ) : null}
        </CardBody>
      </Card>

      {/* Listing window */}
      <Card>
        <CardBody className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink">Listed within</span>
          {[null, 24, 48, 168, 720].map((h) => (
            <button
              key={String(h)}
              onClick={() => onChange({ ...value, activityWindowHours: h })}
              aria-pressed={value.activityWindowHours === h}
              className={`rounded-pill border px-3 py-1 text-xs ${value.activityWindowHours === h ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}
            >
              {h == null ? "Any time" : h < 168 ? `${h}h` : h === 168 ? "7 days" : "30 days"}
            </button>
          ))}
        </CardBody>
      </Card>

      {/* Advanced, grouped */}
      {GROUPS.filter((g) => !(g === "vastu" && hideVastu)).map((g) => {
        const isOpen = open.has(g);
        const fields = FIELD_CATALOG.filter((f) => f.group === g);
        const count = value.rules.filter((r) => fields.some((f) => f.key === r.field)).length;
        return (
          <Card key={g}>
            <button
              className="flex w-full items-center justify-between px-5 py-3.5 text-left"
              aria-expanded={isOpen}
              onClick={() => setOpen((s) => {
                const n = new Set(s);
                if (n.has(g)) n.delete(g);
                else n.add(g);
                return n;
              })}
            >
              <span className="font-display text-lg font-semibold text-ink">
                {GROUP_LABEL[g]} {count ? <Badge tone="forest" className="ml-2 align-middle">{count}</Badge> : null}
              </span>
              <ChevronDown size={18} className={`text-muted transition-transform ${isOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {isOpen ? (
              <CardBody className="border-t border-line-2 pt-3">
                {g === "vastu" ? (
                  <label className="mb-3 flex items-center gap-2 text-sm text-ink">
                    <input
                      type="checkbox"
                      checked={value.vastuEnabled}
                      onChange={(e) => onChange({ ...value, vastuEnabled: e.target.checked })}
                    />
                    Use Vastu preferences for this search
                    <span className="text-xs text-muted">(traditional preferences — not scientific or financial guarantees)</span>
                  </label>
                ) : null}
                {g === "vastu" && !value.vastuEnabled ? (
                  <p className="text-sm text-muted">Off — Vastu data is ignored for matching and scoring.</p>
                ) : (
                  <div className="divide-y divide-line-2">
                    {fields.map((f) => (
                      <FieldRow key={f.key} def={f} rule={ruleFor(value, f.key)} onMode={(m) => setMode(f, m)} onRule={(r) => setRule(f.key, r)} />
                    ))}
                  </div>
                )}
              </CardBody>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

function FieldRow({
  def,
  rule,
  onMode,
  onRule,
}: {
  def: FieldDef;
  rule: CriterionRule | undefined;
  onMode: (m: Mode) => void;
  onRule: (r: CriterionRule) => void;
}) {
  const mode: Mode = rule?.mode ?? "none";
  const inputId = `f-${def.key}`;
  return (
    <div className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-ink" id={`${inputId}-label`}>{def.label}</p>
          {def.help ? <p className="text-xs text-muted">{def.help}</p> : null}
        </div>
        <div role="radiogroup" aria-labelledby={`${inputId}-label`} className="flex flex-wrap gap-1">
          {(["none", "required", "preferred", "avoid"] as Mode[]).map((m) => (
            <button
              key={m}
              role="radio"
              aria-checked={mode === m}
              onClick={() => onMode(m)}
              className={`rounded-pill border px-2.5 py-1 text-xs ${mode === m ? (m === "avoid" ? "border-concern bg-concern-soft text-concern" : "border-forest bg-sage-soft text-forest") : "border-line text-ink-2 hover:bg-surface-2"}`}
            >
              {MODE_LABEL[m]}
            </button>
          ))}
        </div>
      </div>
      {rule ? <div className="mt-2"><ValueEditor def={def} rule={rule} onRule={onRule} labelledBy={`${inputId}-label`} /></div> : null}
    </div>
  );
}

function ValueEditor({ def, rule, onRule, labelledBy }: { def: FieldDef; rule: CriterionRule; onRule: (r: CriterionRule) => void; labelledBy: string }) {
  const t = rule.test;
  const num = (v: string) => (v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {t.kind === "range" ? (
        <>
          <input
            aria-label={`${def.label} minimum`}
            inputMode="decimal"
            value={t.min ?? ""}
            onChange={(e) => onRule({ ...rule, test: { ...t, min: num(e.target.value) } })}
            placeholder="Min"
            className="w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
          />
          <span className="text-xs text-muted">to</span>
          <input
            aria-label={`${def.label} maximum`}
            inputMode="decimal"
            value={t.max ?? ""}
            onChange={(e) => onRule({ ...rule, test: { ...t, max: num(e.target.value) } })}
            placeholder="Max"
            className="w-28 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
          />
          {def.unit ? <span className="text-xs text-muted">{def.unit}</span> : null}
        </>
      ) : t.kind === "oneOf" && def.options ? (
        <div className="flex flex-wrap gap-1" role="group" aria-labelledby={labelledBy}>
          {def.options.map((o) => {
            const on = t.values.includes(o.value);
            return (
              <button
                key={o.value}
                aria-pressed={on}
                onClick={() => onRule({ ...rule, test: { kind: "oneOf", values: on ? t.values.filter((v) => v !== o.value) : [...t.values, o.value] } })}
                className={`rounded-md border px-2 py-1 text-xs ${on ? "border-forest bg-sage-soft text-forest" : "border-line text-ink-2 hover:bg-surface-2"}`}
              >
                {o.label}
              </button>
            );
          })}
          <span className="self-center text-xs text-muted">any of these</span>
        </div>
      ) : t.kind === "oneOf" ? (
        <input
          aria-labelledby={labelledBy}
          defaultValue={t.values.join(", ")}
          onBlur={(e) => onRule({ ...rule, test: { kind: "oneOf", values: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) } })}
          placeholder="Comma-separated, any of"
          className="w-full max-w-sm rounded-lg border border-line bg-surface px-2.5 py-1.5 text-sm"
        />
      ) : (
        <span className="text-xs text-ink-2">{rule.mode === "avoid" ? "Exclude homes that have this" : "Home must have this"}</span>
      )}
      {rule.mode === "preferred" || (rule.mode === "avoid" && rule.avoidHard === false) ? (
        <label className="flex items-center gap-1 text-xs text-ink-2">
          Importance
          <select
            value={rule.weight ?? 3}
            onChange={(e) => onRule({ ...rule, weight: Number(e.target.value) })}
            className="rounded border border-line bg-surface px-1 py-0.5"
          >
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      ) : null}
      {rule.mode === "avoid" ? (
        <label className="flex items-center gap-1 text-xs text-ink-2">
          <input type="checkbox" checked={rule.avoidHard !== false} onChange={(e) => onRule({ ...rule, avoidHard: e.target.checked })} />
          Hard exclusion
        </label>
      ) : null}
    </div>
  );
}
