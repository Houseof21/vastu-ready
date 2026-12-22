"use client";

import * as React from "react";
import Link from "next/link";
import { CheckCircle2, Circle, MessageSquare, X } from "lucide-react";
import { Card, CardBody } from "@/components/ui/primitives";
import { Button } from "@/components/ui/button";
import { TRIAL_STEPS, feedbackHref, markTrialStep, setTrial, useTrial } from "@/lib/trial";

/** Dashboard card: what to try during the agent trial, with feedback at the end. */
export function TrialGuide() {
  const t = useTrial();
  if (!t.on) return null;
  const done = TRIAL_STEPS.filter((s) => t.done.includes(s.id)).length;

  if (t.guideHidden) {
    return (
      <div className="mt-5">
        <Button size="sm" variant="secondary" onClick={() => setTrial({ guideHidden: false })}>
          Show the trial guide ({done} of {TRIAL_STEPS.length} done)
        </Button>
      </div>
    );
  }

  const mail = feedbackHref("agent trial guide");
  return (
    <Card className="mt-5 border-action/40">
      <CardBody>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-ink">Your 5-minute tour</h2>
            <p className="text-sm text-ink-2">
              Sample data only. {done} of {TRIAL_STEPS.length} done.
            </p>
          </div>
          <button
            type="button"
            className="rounded-sm p-1.5 text-ink-2 hover:bg-surface-2 hover:text-ink"
            aria-label="Hide the trial guide"
            onClick={() => setTrial({ guideHidden: true })}
          >
            <X size={18} />
          </button>
        </div>
        <ol className="mt-3 space-y-2">
          {TRIAL_STEPS.map((s, i) => {
            const isDone = t.done.includes(s.id);
            return (
              <li key={s.id}>
                <Link
                  href={s.href}
                  onClick={() => markTrialStep(s.id)}
                  className="flex gap-3 rounded-lg border border-line p-3 transition-colors hover:border-line-strong hover:bg-surface-2"
                >
                  {isDone ? (
                    <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-confirmed" aria-label="Done" />
                  ) : (
                    <Circle size={20} className="mt-0.5 shrink-0 text-muted" aria-label="Not done yet" />
                  )}
                  <span>
                    <span className="block text-sm font-semibold text-ink">
                      {i + 1}. {s.title}
                    </span>
                    <span className="block text-sm text-ink-2">{s.body}</span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
        <div className="mt-4 rounded-lg bg-surface-2 p-3 text-sm text-ink-2">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <MessageSquare size={16} aria-hidden /> Tell us what you think
          </p>
          <p className="mt-1">What would make this worth using with your buyers? What&apos;s confusing or missing?</p>
          {mail ? (
            <a href={mail} className="mt-2 inline-flex min-h-10 items-center rounded-sm bg-action px-4 text-sm font-semibold text-on-action hover:bg-action-hover">
              Send feedback
            </a>
          ) : (
            <p className="mt-1">Just reply to whoever sent you this link.</p>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
