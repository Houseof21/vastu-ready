"use client";

import * as React from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { useInbox } from "@/lib/inbox";
import { useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { AGENT_ID, markRead, normalizeWorkspace } from "@/domain/shared-workspace";
import { useNow } from "@/lib/use-matches";
import { useAllProperties } from "@/lib/use-scored";
import { EmptyState, ErrorState, PageHeader, Skeleton, relativeTime } from "@/components/ui/status";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

/**
 * In-app inbox: every shared-workspace update (new home, rating, feedback, comment,
 * reply, tour change) with a deep link to the exact home and its conversation.
 * Read state is per person. No email or text is needed to use any of this.
 */
export default function InboxPage() {
  const inbox = useInbox();
  const { role, actingAs, workspaces, updateWorkspace } = useUserState();
  const { user } = useAuth();
  const now = useNow();
  const props = useAllProperties();
  const addressOf = (id?: string) => {
    if (!id) return null;
    const p = props.find((x) => x.id === id);
    if (p) return p.address.line1;
    for (const w of workspaces) {
      const h = w.sharedHomes.find((x) => x.propertyId === id);
      if (h?.external) return h.external.address;
    }
    return null;
  };
  const [filter, setFilter] = React.useState<"unread" | "all">("unread");
  const items = filter === "unread" ? inbox.items.filter((i) => i.unread) : inbox.items;

  async function markAllRead() {
    const t = Date.now();
    if (inbox.mode === "demo") {
      const pid = role === "realtor" ? AGENT_ID : actingAs;
      for (const w of workspaces) updateWorkspace(w.id, (x) => markRead(normalizeWorkspace(x), pid, "all", t));
    } else {
      const sb = getBrowserSupabase();
      if (!sb || !user) return;
      const ids = [...new Set(inbox.items.filter((i) => i.unread).map((i) => i.workspaceId))];
      await sb.from("notification_reads").upsert(
        ids.map((client_id) => ({ user_id: user.id, client_id, scope: "all", read_at: new Date(t).toISOString() })),
        { onConflict: "user_id,client_id,scope" },
      );
      inbox.refresh();
    }
  }

  return (
    <div className="container-page max-w-4xl py-6">
      <PageHeader
        title={role === "realtor" ? "Inbox" : "Activity"}
        description={inbox.mode === "demo" ? "Updates from workspaces saved in this browser (demo)." : inbox.realtime ? "Updates from your shared workspaces, live." : "Updates from your shared workspaces. Refreshes when you return to this tab and every minute."}
        actions={
          inbox.unread ? (
            <Button variant="secondary" size="sm" onClick={markAllRead}>
              <CheckCheck size={16} aria-hidden /> Mark all read
            </Button>
          ) : null
        }
      />
      <div role="tablist" aria-label="Show" className="mt-4 inline-flex rounded-sm border border-line bg-surface-2 p-0.5">
        {(["unread", "all"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={filter === k}
            onClick={() => setFilter(k)}
            className={cn("min-h-10 rounded-[6px] px-3 text-sm font-medium", filter === k ? "bg-surface text-ink shadow-xs" : "text-ink-2")}
          >
            {k === "unread" ? `Unread (${inbox.unread})` : "All activity"}
          </button>
        ))}
      </div>
      <div className="mt-4">
        {inbox.error ? <ErrorState body={inbox.error} onRetry={inbox.refresh} /> : null}
        {inbox.loading && !inbox.items.length ? (
          <div className="space-y-2">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Bell size={20} />}
            title={filter === "unread" ? "You're all caught up" : "No activity yet"}
            body={filter === "unread" ? "New homes, ratings, comments and tour updates from others will show up here." : "Activity appears once someone adds or responds to a home in a shared workspace."}
          />
        ) : (
          <ul className="divide-y divide-line-2 rounded-lg border border-line bg-surface">
            {items.map((i) => (
              <li key={i.key}>
                <Link
                  href={`/workspace/${i.workspaceId}${i.propertyId ? `?home=${encodeURIComponent(i.propertyId)}` : ""}`}
                  className="flex min-h-16 items-start gap-3 px-4 py-3 hover:bg-surface-2/60"
                >
                  <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-pill", i.unread ? "bg-action" : "bg-transparent")} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", i.unread ? "font-semibold text-ink" : "text-ink")}>{i.message}</span>
                    <span className="block truncate text-xs text-ink-2">
                      {[addressOf(i.propertyId), i.workspaceName, relativeTime(i.at, now)].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  {i.unread ? <span className="sr-only">Unread</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
