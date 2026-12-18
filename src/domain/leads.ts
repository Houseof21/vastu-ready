import { z } from "zod";

/** Public lead form validation (server-side source of truth). */
export const CONSENT_TEXT =
  "I agree that this agent may contact me about homes by email or phone. I can opt out at any time.";

export const LeadInput = z.object({
  slug: z.string().regex(/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().max(254).email(),
  phone: z.string().trim().max(40).optional().or(z.literal("")),
  message: z.string().trim().max(2000).optional().or(z.literal("")),
  consent: z.literal(true),
  /** Honeypot — must be empty. */
  website: z.string().max(0).optional().or(z.literal("")),
});
export type LeadInput = z.infer<typeof LeadInput>;

/** Fixed-window limiter (in-memory per server instance; DB constraints still apply). */
export function makeRateLimiter(limit: number, windowMs: number) {
  const hits = new Map<string, { n: number; start: number }>();
  return (key: string, now: number): boolean => {
    const h = hits.get(key);
    if (!h || now - h.start >= windowMs) {
      hits.set(key, { n: 1, start: now });
      return true;
    }
    if (h.n >= limit) return false;
    h.n++;
    return true;
  };
}
