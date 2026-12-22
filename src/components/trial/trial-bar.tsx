"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useUserState } from "@/components/providers/user-state";
import { feedbackHref, setTrial, useTrial } from "@/lib/trial";

/** Thin bar on every app page during the agent trial: sample-data notice, view switch, feedback, exit. */
export function TrialBar() {
  const t = useTrial();
  const router = useRouter();
  const { role, setRole } = useUserState();
  if (!t.on) return null;
  const mail = feedbackHref("trial bar");
  const agent = role === "realtor";
  return (
    <div className="border-b border-line bg-sage-soft px-4 py-2 text-sm text-ink" role="region" aria-label="Agent trial">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="font-semibold">Agent trial · sample data</span>
        {agent ? (
          <Link href="/dashboard" className="text-action hover:underline">Trial guide</Link>
        ) : null}
        <button
          type="button"
          className="text-action hover:underline"
          onClick={() => {
            setRole(agent ? "buyer" : "realtor");
            router.push(agent ? "/home" : "/dashboard");
          }}
        >
          {agent ? "See what your buyer sees" : "Back to agent view"}
        </button>
        {mail ? (
          <a href={mail} className="text-action hover:underline">Send feedback</a>
        ) : null}
        <button type="button" className="ml-auto text-ink-2 hover:text-ink hover:underline" onClick={() => setTrial({ on: false })}>
          End trial
        </button>
      </div>
    </div>
  );
}
