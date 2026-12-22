"use client";

import Link from "next/link";
import { Plus, Bell, Pencil, Trash2 } from "lucide-react";
import { Container, Card, CardBody, Badge } from "@/components/ui/primitives";
import { ButtonLink } from "@/components/ui/button";
import { useUserState } from "@/components/providers/user-state";
import { NOTIFY_LABEL } from "@/domain/search";
import { criteriaOf, describeCriteria } from "@/domain/criteria";

export default function SearchesPage() {
  const { savedSearches, removeSavedSearch } = useUserState();
  const sorted = [...savedSearches].sort((a, b) => b.updatedAt - a.updatedAt);

  return (
    <Container className="py-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="font-display text-[1.75rem] font-semibold tracking-tight text-ink md:text-[2rem]">Saved searches</h1>
        </div>
        <ButtonLink href="/searches/new" variant="primary"><Plus size={15} /> New saved search</ButtonLink>
      </div>

      {sorted.length === 0 ? (
        <Card className="mt-6">
          <CardBody>
            <p className="text-sm text-ink-2">No saved searches yet. Create one to capture your must-haves and preferences, then view its matches any time.</p>
          </CardBody>
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {sorted.map((s) => (
            <Card key={s.id}>
              <CardBody>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-ink">{s.name}</p>
                  <Badge tone="neutral"><Bell size={11} className="mr-1 inline" />{NOTIFY_LABEL[s.notify]}</Badge>
                </div>
                <p className="mt-1 text-sm text-ink-2">{describeCriteria(criteriaOf(s))}</p>
                {s.notify !== "off" ? (
                  <p className="mt-1 text-[0.7rem] text-muted">Email delivery depends on setup — see Settings → Integrations.</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={`/searches/${s.id}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm bg-action px-3 text-sm font-semibold text-on-action hover:bg-action-hover md:min-h-9">View matches</Link>
                  <Link href={`/searches/${s.id}?edit=1`} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-ink hover:bg-surface-2 md:min-h-9"><Pencil size={12} /> Edit</Link>
                  <button onClick={() => removeSavedSearch(s.id)} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border border-line-strong bg-surface px-3 text-sm font-medium text-fail hover:bg-surface-2 md:min-h-9"><Trash2 size={12} /> Delete</button>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </Container>
  );
}
