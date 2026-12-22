/**
 * Embeddable widget framing rules. Every page refuses to be framed except
 * /embed/<slug>, which can be framed only by the agent's allow-listed https sites
 * (and this app itself). Pure and tested.
 */
const HOST = /^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$/;

/** Accepts "example.com", "https://www.example.com/", rejects ports, paths, wildcards, http. */
export function normalizeEmbedDomain(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  if (s.startsWith("http://")) return null;
  s = s.replace(/^https:\/\//, "").replace(/\/$/, "");
  return HOST.test(s) ? s : null;
}

export function sanitizeEmbedDomains(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  const out = new Set<string>();
  for (const d of list) {
    const n = typeof d === "string" ? normalizeEmbedDomain(d) : null;
    if (n) out.add(n);
    if (out.size >= 20) break;
  }
  return [...out];
}

export function embedSlug(path: string): string | null {
  const m = /^\/embed\/([a-z0-9][a-z0-9-]{1,38}[a-z0-9])\/?$/.exec(path);
  return m ? m[1] : null;
}

/** Value for Content-Security-Policy frame-ancestors on a given path. */
export function frameAncestors(path: string, allowed: string[]): string {
  if (!embedSlug(path)) return "'none'";
  return ["'self'", ...sanitizeEmbedDomains(allowed).map((d) => `https://${d}`)].join(" ");
}

export function embedSnippet(appUrl: string, slug: string): string {
  const src = `${appUrl.replace(/\/$/, "")}/embed/${slug}`;
  return `<iframe src="${src}" title="Home search" style="width:100%;max-width:640px;height:720px;border:0" loading="lazy"></iframe>`;
}
