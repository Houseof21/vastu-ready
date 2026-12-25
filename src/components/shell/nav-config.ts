import {
  Bell,
  CalendarClock,
  FileCheck2,
  Megaphone,
  Compass,
  FileSearch,
  Flame,
  GitCompare,
  Home,
  LayoutDashboard,
  ListChecks,
  Bookmark,
  BookmarkCheck,
  Settings,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/components/providers/user-state";

/**
 * Role-specific navigation (design spec §4). Every entry is a real route that
 * exists today; modules that aren't built yet are simply absent.
 */
export type NavItem = { href: string; label: string; icon: LucideIcon; match?: string[] };
export type NavGroup = { label: string; items: NavItem[] };

export const AGENT_NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/dashboard", label: "Today", icon: LayoutDashboard },
      { href: "/clients", label: "Clients & CRM", icon: Users, match: ["/workspace", "/team/clients", "/contacts", "/pipeline"] },
      { href: "/inbox", label: "Inbox", icon: Bell },
      { href: "/tasks", label: "Tasks", icon: ListChecks },
    ],
  },
  {
    label: "Real estate",
    items: [
      { href: "/feed", label: "Property search", icon: Compass, match: ["/search", "/property", "/searches", "/compare"] },
      { href: "/hot-sheet", label: "Hot Sheet", icon: Flame },
      { href: "/tours", label: "Showings", icon: CalendarClock },
      { href: "/analyze", label: "Property intelligence", icon: FileSearch, match: ["/report", "/verify"] },
      { href: "/transactions", label: "Transactions", icon: FileCheck2, match: ["/new-construction", "/builders"] },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/growth", label: "Growth", icon: Megaphone },
      { href: "/settings", label: "Team & settings", icon: Settings, match: ["/pricing", "/team"] },
    ],
  },
];

/**
 * Second-level tabs: destinations that used to be separate sidebar items stay one
 * click away inside their section (no module removed, no duplicate route).
 */
export type SectionTab = { href: string; label: string };
export const AGENT_SECTIONS: { prefixes: string[]; tabs: SectionTab[] }[] = [
  {
    prefixes: ["/clients", "/contacts", "/pipeline"],
    tabs: [
      { href: "/clients", label: "Client workspaces" },
      { href: "/contacts", label: "Contacts" },
      { href: "/pipeline", label: "Pipeline" },
    ],
  },
  {
    prefixes: ["/feed", "/searches", "/compare"],
    tabs: [
      { href: "/feed", label: "Discover" },
      { href: "/searches", label: "Saved searches" },
      { href: "/compare", label: "Compare" },
    ],
  },
  {
    prefixes: ["/analyze", "/verify"],
    tabs: [
      { href: "/analyze", label: "Analyze" },
      { href: "/verify", label: "Verify queue" },
    ],
  },
  {
    prefixes: ["/transactions", "/new-construction"],
    tabs: [
      { href: "/transactions", label: "Transactions" },
      { href: "/new-construction", label: "New construction" },
    ],
  },
];

export function sectionFor(pathname: string): { tabs: SectionTab[]; active: string } | null {
  for (const s of AGENT_SECTIONS) {
    const hit = s.tabs.find((t) => pathname === t.href || pathname.startsWith(t.href + "/"));
    if (hit && s.prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
      // only top-level section pages show tabs (not /clients/... detail screens)
      if (pathname !== hit.href) return null;
      return { tabs: s.tabs, active: hit.href };
    }
  }
  return null;
}

export const BUYER_NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/home", label: "My workspace", icon: Home, match: ["/workspace"] },
      { href: "/feed", label: "Discover", icon: Compass, match: ["/search", "/property"] },
      { href: "/tours", label: "Tours", icon: CalendarClock },
      { href: "/inbox", label: "Activity", icon: Bell },
      { href: "/saved", label: "Saved homes", icon: Bookmark },
      { href: "/searches", label: "Saved searches", icon: BookmarkCheck },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/analyze", label: "Analyze a home", icon: FileSearch, match: ["/report"] },
      { href: "/compare", label: "Compare", icon: GitCompare },
      { href: "/preferences", label: "Preferences", icon: SlidersHorizontal, match: ["/intake"] },
      { href: "/settings", label: "Settings", icon: Settings, match: ["/pricing"] },
    ],
  },
];

/** Bottom bar on phones: four core destinations; everything else lives under More. */
export const AGENT_MOBILE = ["/dashboard", "/hot-sheet", "/clients", "/inbox"];
export const BUYER_MOBILE = ["/home", "/feed", "/tours", "/inbox"];

export function navFor(role: Role): { groups: NavGroup[]; mobile: string[]; home: string } {
  return role === "realtor"
    ? { groups: AGENT_NAV, mobile: AGENT_MOBILE, home: "/dashboard" }
    : { groups: BUYER_NAV, mobile: BUYER_MOBILE, home: "/home" };
}

export function isActive(pathname: string, item: NavItem): boolean {
  const prefixes = [item.href, ...(item.match ?? [])];
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export const allItems = (groups: NavGroup[]) => groups.flatMap((g) => g.items);

/**
 * Agent-only areas: buyers get a short notice there instead of agent metrics.
 * This is about showing the right experience, not access control (data access is
 * enforced by RLS and the paid-route gate).
 */
export const AGENT_ONLY_PREFIXES = [
  "/dashboard",
  "/hot-sheet",
  "/clients",
  "/verify",
  "/pipeline",
  "/growth",
  "/tasks",
  "/transactions",
  "/builders",
  "/contacts",
] as const;

export function isAgentOnlyPath(pathname: string): boolean {
  return AGENT_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** The one nav item for this path (most specific match wins), so two items never highlight at once. */
export function activeHref(pathname: string, items: NavItem[]): string | null {
  let best: { href: string; len: number } | null = null;
  for (const it of items) {
    for (const p of [it.href, ...(it.match ?? [])]) {
      if ((pathname === p || pathname.startsWith(p + "/")) && (!best || p.length > best.len)) best = { href: it.href, len: p.length };
    }
  }
  return best?.href ?? null;
}
