import {
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileCheck2,
  Megaphone,
  Compass,
  FileSearch,
  Flame,
  GitCompare,
  Home,
  KanbanSquare,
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
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/feed", label: "Discover", icon: Compass, match: ["/search"] },
      { href: "/hot-sheet", label: "Hot Sheet", icon: Flame },
      { href: "/clients", label: "Clients", icon: Users, match: ["/workspace", "/team/clients"] },
      { href: "/searches", label: "Saved searches", icon: BookmarkCheck },
      { href: "/inbox", label: "Inbox", icon: Bell },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/analyze", label: "Intelligence", icon: FileSearch, match: ["/property", "/report"] },
      { href: "/verify", label: "Verify", icon: ClipboardCheck },
      { href: "/tours", label: "Showings", icon: CalendarClock },
      { href: "/new-construction", label: "New construction", icon: Building2, match: ["/builders"] },
      { href: "/transactions", label: "Transactions", icon: FileCheck2 },
    ],
  },
  {
    label: "Business",
    items: [
      { href: "/pipeline", label: "Pipeline", icon: KanbanSquare },
      { href: "/growth", label: "Growth", icon: Megaphone },
      { href: "/tasks", label: "Tasks", icon: ListChecks },
      { href: "/settings", label: "Team & settings", icon: Settings, match: ["/pricing"] },
    ],
  },
];

export const BUYER_NAV: NavGroup[] = [
  {
    label: "Workspace",
    items: [
      { href: "/home", label: "My workspace", icon: Home, match: ["/workspace"] },
      { href: "/feed", label: "Discover", icon: Compass, match: ["/search"] },
      { href: "/tours", label: "Tours", icon: CalendarClock },
      { href: "/inbox", label: "Activity", icon: Bell },
      { href: "/saved", label: "Saved homes", icon: Bookmark },
      { href: "/searches", label: "Saved searches", icon: BookmarkCheck },
    ],
  },
  {
    label: "Tools",
    items: [
      { href: "/analyze", label: "Analyze a home", icon: FileSearch, match: ["/property", "/report"] },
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
