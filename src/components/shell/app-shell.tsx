"use client";

import { SectionTabs } from "./section-tabs";
import * as React from "react";
import Link from "next/link";
import { TrialBar } from "@/components/trial/trial-bar";
import { AgentOnlyNotice } from "@/components/shell/agent-only-notice";
import { usePathname, useRouter } from "next/navigation";
import { Bell, ChevronsLeft, ChevronsRight, LogIn, LogOut, MoreHorizontal, Search, UserRound } from "lucide-react";
import { brand } from "@/config/brand";
import { BrandMark, Wordmark } from "@/components/brand/brand-mark";
import { useHydrated, useUserState } from "@/components/providers/user-state";
import { useAuth } from "@/components/providers/auth-provider";
import { useCatalog } from "@/components/providers/catalog";
import { Dialog } from "@/components/ui/dialog";
import { ThemeToggle } from "./theme";
import { activeHref, allItems, isAgentOnlyPath, navFor, type NavGroup, type NavItem } from "./nav-config";
import { useInbox } from "@/lib/inbox";
import { cn } from "@/lib/cn";

const COLLAPSE_KEY = "vr-sidebar";

const collapseListeners = new Set<() => void>();
function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "rail";
  } catch {
    return false;
  }
}
function useCollapsed(): [boolean, () => void] {
  const collapsed = React.useSyncExternalStore(
    (cb) => {
      collapseListeners.add(cb);
      return () => collapseListeners.delete(cb);
    },
    readCollapsed,
    () => false,
  );
  const toggle = React.useCallback(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, readCollapsed() ? "full" : "rail");
    } catch {
      /* not persisted */
    }
    collapseListeners.forEach((l) => l());
  }, []);
  return [collapsed, toggle];
}

function UnreadDot({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return (
    <span className={cn("grid h-5 min-w-5 place-items-center rounded-pill bg-action px-1 text-[0.68rem] font-semibold leading-none text-on-action", className)}>
      {n > 99 ? "99+" : n}
      <span className="sr-only"> unread</span>
    </span>
  );
}

function SideLink({ item, active, collapsed, badge }: { item: NavItem; active: boolean; collapsed: boolean; badge?: number }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      title={collapsed ? item.label : undefined}
      className={cn(
        "group relative flex h-10 items-center gap-3 rounded-sm px-3 text-sm font-medium transition-colors",
        active ? "bg-selected text-selected-text" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
        collapsed && "xl:justify-center xl:px-0",
        "max-xl:justify-center max-xl:px-0",
      )}
    >
      <Icon size={19} strokeWidth={1.85} aria-hidden className="shrink-0" />
      <span className={cn("truncate", collapsed ? "sr-only" : "max-xl:sr-only")}>{item.label}</span>
      {badge ? (
        <UnreadDot n={badge} className={cn("ml-auto max-xl:absolute max-xl:right-1 max-xl:top-0.5", collapsed && "xl:absolute xl:right-1 xl:top-0.5")} />
      ) : null}
    </Link>
  );
}

function AccountBlock({ collapsed }: { collapsed: boolean }) {
  const router = useRouter();
  const { user, loading, signOut, configured } = useAuth();
  const { role } = useUserState();
  if (loading) return <div className="h-10" />;
  return (
    <div className={cn("space-y-2", collapsed ? "xl:hidden" : "", "max-xl:hidden")}>
      <div className="flex items-center gap-2.5 rounded-sm px-2 py-1.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-pill bg-surface-2 text-xs font-semibold text-ink-2" aria-hidden>
          {(user?.email?.[0] ?? (role === "realtor" ? "A" : "B")).toUpperCase()}
        </span>
        <div className="min-w-0 text-xs">
          <p className="truncate font-medium text-ink">{user?.email ?? (configured ? "Not signed in" : "Demo mode")}</p>
          <p className="text-muted">{role === "realtor" ? "Agent" : "Buyer"}</p>
        </div>
      </div>
      <ThemeToggle compact />
      {user ? (
        <button
          type="button"
          onClick={async () => {
            await signOut();
            router.push("/feed");
          }}
          className="flex h-9 w-full items-center gap-2 rounded-sm px-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
        >
          <LogOut size={16} aria-hidden /> Sign out
        </button>
      ) : configured ? (
        <Link href="/sign-in" className="flex h-9 w-full items-center gap-2 rounded-sm px-2 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink">
          <LogIn size={16} aria-hidden /> Sign in
        </Link>
      ) : null}
    </div>
  );
}

function Sidebar({ groups, home, collapsed, onToggle, unread }: { groups: NavGroup[]; home: string; collapsed: boolean; onToggle: () => void; unread: number }) {
  const pathname = usePathname();
  const current = activeHref(pathname, allItems(groups));
  return (
    <aside
      aria-label="Primary"
      className={cn(
        "sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-surface md:flex print:hidden",
        "w-[68px]",
        collapsed ? "xl:w-[68px]" : "xl:w-[232px]",
      )}
    >
      <div className={cn("flex h-16 items-center border-b border-line-2 px-3", collapsed ? "justify-center" : "xl:justify-between max-xl:justify-center")}>
        <Link href={home} aria-label={`${brand.name} home`} className="flex items-center gap-2.5">
          <BrandMark />
          <span className={cn("font-display text-[1.02rem] font-semibold tracking-tight text-ink", collapsed ? "hidden" : "hidden xl:inline")}>{brand.name}</span>
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 py-3">
        {groups.map((g) => (
          <div key={g.label} className="mb-4">
            <p className={cn("mb-1 px-3 text-xs font-medium text-muted", collapsed ? "sr-only" : "max-xl:sr-only")}>{g.label}</p>
            <ul className="space-y-0.5">
              {g.items.map((it) => (
                <li key={it.href}>
                  <SideLink item={it} active={it.href === current} collapsed={collapsed} badge={it.href === "/inbox" ? unread : undefined} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line-2 p-2.5">
        <AccountBlock collapsed={collapsed} />
        <button
          type="button"
          onClick={onToggle}
          className="mt-2 hidden h-9 w-full items-center justify-center gap-2 rounded-sm text-xs font-medium text-ink-2 hover:bg-surface-2 hover:text-ink xl:flex"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronsRight size={16} aria-hidden /> : <><ChevronsLeft size={16} aria-hidden /> Collapse</>}
        </button>
      </div>
    </aside>
  );
}

type Cmd = { id: string; label: string; hint: string; href: string };

function CommandPalette({ open, onClose, groups }: { open: boolean; onClose: () => void; groups: NavGroup[] }) {
  return (
    <Dialog open={open} onClose={onClose} title="Search" description="Pages, clients and homes you can access." className="md:mt-[12vh] md:mb-auto">
      {open ? <PaletteBody onClose={onClose} groups={groups} /> : null}
    </Dialog>
  );
}

function PaletteBody({ onClose, groups }: { onClose: () => void; groups: NavGroup[] }) {
  const router = useRouter();
  const { catalog } = useCatalog();
  const { workspaces, role } = useUserState();
  const [q, setQ] = React.useState("");
  const [sel, setSel] = React.useState(0);

  const results = React.useMemo<Cmd[]>(() => {
    const term = q.trim().toLowerCase();
    const pages: Cmd[] = allItems(groups).map((i) => ({ id: `nav:${i.href}`, label: i.label, hint: "Go to", href: i.href }));
    const clients: Cmd[] = workspaces.map((w) => ({
      id: `ws:${w.id}`,
      label: role === "realtor" ? w.clientName : `Workspace with ${w.realtorName}`,
      hint: role === "realtor" ? "Client" : "Workspace",
      href: `/workspace/${w.id}`,
    }));
    const homes: Cmd[] = catalog.map((p) => ({
      id: `home:${p.id}`,
      label: `${p.address.line1}, ${p.address.city}`,
      hint: "Home",
      href: `/property/${p.id}`,
    }));
    const all = [...pages, ...clients, ...homes];
    if (!term) return [...pages.slice(0, 8), ...clients.slice(0, 4)];
    return all.filter((c) => c.label.toLowerCase().includes(term)).slice(0, 12);
  }, [q, groups, workspaces, catalog, role]);

  const go = (c: Cmd | undefined) => {
    if (!c) return;
    onClose();
    router.push(c.href);
  };

  return (
    <>
      <label className="relative block">
        <span className="sr-only">Search</span>
        <Search size={18} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          data-autofocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, results.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              go(results[sel]);
            }
          }}
          role="combobox"
          aria-expanded="true"
          aria-controls="cmd-results"
          aria-activedescendant={results[sel] ? `cmd-${results[sel].id}` : undefined}
          placeholder="Search pages, clients, addresses…"
          className="h-11 w-full rounded-sm border border-line-strong bg-surface pl-10 pr-3 text-[0.95rem] text-ink placeholder:text-muted"
        />
      </label>
      <ul id="cmd-results" role="listbox" aria-label="Results" className="mt-3 space-y-0.5">
        {results.length === 0 ? <li className="px-3 py-6 text-center text-sm text-ink-2">No matches. Try a street name or a page.</li> : null}
        {results.map((r, i) => (
          <li key={r.id} id={`cmd-${r.id}`} role="option" aria-selected={i === sel}>
            <button
              type="button"
              onMouseEnter={() => setSel(i)}
              onClick={() => go(r)}
              className={cn("flex min-h-11 w-full items-center justify-between gap-3 rounded-sm px-3 text-left text-sm", i === sel ? "bg-selected text-selected-text" : "text-ink hover:bg-surface-2")}
            >
              <span className="truncate">{r.label}</span>
              <span className="shrink-0 text-xs text-muted">{r.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function ClientContext() {
  const { role, workspaces, activeWorkspaceId, setActiveWorkspace } = useUserState();
  const pathname = usePathname();
  if (role !== "realtor" || workspaces.length === 0) return null;
  // Inside a client's workspace, that workspace IS the context: show it, don't offer a
  // second, possibly different client that page actions could be confused with.
  const m = pathname.match(/^\/workspace\/([^/]+)/);
  if (m) {
    const ws = workspaces.find((w) => w.id === decodeURIComponent(m[1]!));
    return ws ? (
      <p className="hidden max-w-[16rem] items-center gap-2 truncate text-sm lg:flex">
        <span className="text-muted">Client</span>
        <span className="truncate font-medium text-ink">{ws.clientName}</span>
      </p>
    ) : null;
  }
  return (
    <label className="hidden items-center gap-2 text-sm lg:flex">
      <span className="text-muted">Client focus</span>
      <select
        value={activeWorkspaceId ?? ""}
        onChange={(e) => setActiveWorkspace(e.target.value || null)}
        className="h-9 max-w-[14rem] rounded-sm border border-line-strong bg-surface px-2 text-sm text-ink"
      >
        <option value="">All clients</option>
        {workspaces.map((w) => (
          <option key={w.id} value={w.id}>
            {w.clientName}
          </option>
        ))}
      </select>
    </label>
  );
}

function TopBar({ onSearch, unread, home }: { onSearch: () => void; unread: number; home: string }) {
  return (
    <header className="sticky top-0 z-40 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-3 border-b border-line bg-canvas/90 pt-[env(safe-area-inset-top)] px-4 backdrop-blur supports-[backdrop-filter]:bg-canvas/80 md:px-6 xl:px-8 print:hidden">
      <Link href={home} className="md:hidden" aria-label={`${brand.name} home`}>
        <Wordmark />
      </Link>
      <button
        type="button"
        onClick={onSearch}
        className="ml-auto flex h-11 items-center gap-2 rounded-sm border border-line bg-surface px-3 text-sm text-muted hover:border-line-strong md:ml-0 md:h-10 md:w-[min(28rem,40vw)]"
        aria-label="Search pages, clients and homes"
      >
        <Search size={17} aria-hidden />
        <span className="hidden md:inline">Search pages, clients, addresses</span>
        <kbd className="ml-auto hidden rounded-[4px] border border-line px-1.5 text-[0.7rem] font-medium text-muted lg:inline">Ctrl K</kbd>
      </button>
      <div className="flex items-center gap-2 md:ml-auto">
        <ClientContext />
        <Link
          href="/inbox"
          className="relative grid h-11 w-11 place-items-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink md:h-10 md:w-10"
          aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"}
        >
          <Bell size={20} strokeWidth={1.85} aria-hidden />
          {unread ? <UnreadDot n={unread} className="absolute -right-0.5 -top-0.5" /> : null}
        </Link>
        <Link href="/settings" className="grid h-11 w-11 place-items-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-ink md:hidden" aria-label="Account and settings">
          <UserRound size={20} strokeWidth={1.85} aria-hidden />
        </Link>
      </div>
    </header>
  );
}

function MobileNav({ groups, mobile, unread }: { groups: NavGroup[]; mobile: string[]; unread: number }) {
  const pathname = usePathname();
  const [more, setMore] = React.useState(false);
  const items = allItems(groups);
  const primary = mobile.map((h) => items.find((i) => i.href === h)).filter(Boolean) as NavItem[];
  const rest = items.filter((i) => !mobile.includes(i.href));
  const current = activeHref(pathname, items);
  const moreActive = rest.some((i) => i.href === current);
  return (
    <>
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden print:hidden">
        <ul className="grid grid-cols-5">
          {primary.map((it) => {
            const active = it.href === current;
            const Icon = it.icon;
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("relative flex h-16 flex-col items-center justify-center gap-1 text-[0.7rem] font-medium", active ? "text-selected-text" : "text-ink-2")}
                >
                  <span className={cn("grid h-7 w-12 place-items-center rounded-pill", active && "bg-selected")}>
                    <Icon size={20} strokeWidth={1.85} aria-hidden />
                  </span>
                  <span className="max-w-full truncate px-1">{it.label}</span>
                  {it.href === "/inbox" && unread ? <UnreadDot n={unread} className="absolute right-[18%] top-1.5" /> : null}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => setMore(true)}
              aria-haspopup="dialog"
              className={cn("flex h-16 w-full flex-col items-center justify-center gap-1 text-[0.7rem] font-medium", moreActive ? "text-selected-text" : "text-ink-2")}
            >
              <span className={cn("grid h-7 w-12 place-items-center rounded-pill", moreActive && "bg-selected")}>
                <MoreHorizontal size={20} aria-hidden />
              </span>
              More
            </button>
          </li>
        </ul>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="More" variant="sheet">
        <ul className="grid grid-cols-2 gap-1.5">
          {rest.map((it) => {
            const Icon = it.icon;
            return (
              <li key={it.href}>
                <Link
                  href={it.href}
                  onClick={() => setMore(false)}
                  className={cn("flex min-h-12 items-center gap-2.5 rounded-sm border border-line px-3 text-sm font-medium", it.href === current ? "bg-selected text-selected-text" : "text-ink hover:bg-surface-2")}
                >
                  <Icon size={18} aria-hidden /> {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line-2 pt-4">
          <span className="text-sm text-ink-2">Theme</span>
          <ThemeToggle />
        </div>
      </Dialog>
    </>
  );
}

export function AppFooter() {
  const { live } = useCatalog();
  return (
    <footer className="mt-12 border-t border-line-2 px-4 py-6 text-xs leading-relaxed text-muted md:px-6 xl:px-8 print:hidden">
      <p className="max-w-3xl">
        Vastu is a traditional architectural framework; facing and Vastu notes describe alignment with it and your stated preferences — not outcomes.
        Estimated or reported details are labelled and should be verified before an offer.
        {live ? " Listing data is provided by the connected source and may change." : " Demo build — properties shown are fictional."}
      </p>
      <p className="mt-2">
        © {new Date().getFullYear()} {brand.legalName}
      </p>
    </footer>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { role } = useUserState();
  const hydrated = useHydrated();
  const pathname = usePathname();
  const agentOnly = isAgentOnlyPath(pathname);
  const buyerOnAgentPage = hydrated && role !== "realtor" && agentOnly;
  // Until this browser's role is known, don't flash agent metrics on agent-only pages.
  const holdAgentPage = !hydrated && agentOnly;
  const { groups, mobile, home } = navFor(role);
  const [collapsed, toggle] = useCollapsed();
  const [cmd, setCmd] = React.useState(false);
  const { unread } = useInbox();

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmd(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-h-dvh">
      <a href="#main" className="sr-only z-[70] rounded-sm bg-action px-3 py-2 text-on-action focus:not-sr-only focus:fixed focus:left-3 focus:top-3">
        Skip to content
      </a>
      <Sidebar groups={groups} home={home} collapsed={collapsed} onToggle={toggle} unread={unread} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar onSearch={() => setCmd(true)} unread={unread} home={home} />
        <TrialBar />
        <main id="main" className="min-w-0 flex-1">
          {role === "realtor" && !buyerOnAgentPage && !holdAgentPage ? <SectionTabs /> : null}
          {buyerOnAgentPage ? <AgentOnlyNotice /> : holdAgentPage ? null : children}
        </main>
        <AppFooter />
        <div className="h-16 md:hidden" aria-hidden />
      </div>
      <MobileNav groups={groups} mobile={mobile} unread={unread} />
      <CommandPalette open={cmd} onClose={() => setCmd(false)} groups={groups} />
    </div>
  );
}
