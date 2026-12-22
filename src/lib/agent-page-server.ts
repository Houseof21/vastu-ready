import { getAdminSupabase } from "@/lib/supabase/admin";

export type PublicAgentPage = { slug: string; display_name: string; brokerage: string | null; bio: string | null; show_vastu: boolean; enabled: boolean };

/** Server-only: an enabled agent page, or the fictional demo page when no backend is configured. */
export async function loadAgentPage(slug: string): Promise<{ page: PublicAgentPage; demo: boolean } | null> {
  const admin = getAdminSupabase();
  if (admin) {
    const { data } = await admin.from("agent_pages").select("slug,display_name,brokerage,bio,show_vastu,enabled").eq("slug", slug).maybeSingle();
    const p = data as PublicAgentPage | null;
    return p?.enabled ? { page: p, demo: false } : null;
  }
  if (slug === "demo")
    return {
      demo: true,
      page: { slug: "demo", display_name: "Jordan Example (fictional agent)", brokerage: "Example Realty — demo", bio: "This is a sample agent page. Nothing submitted here is sent anywhere.", show_vastu: true, enabled: true },
    };
  return null;
}
