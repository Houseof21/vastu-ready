/**
 * The fictional Hot Sheet history is generated relative to one fixed moment per
 * trial, kept in this browser, so refreshing never invents new times (and event
 * ids — which carry source times — stay stable, so review state sticks).
 * Resetting the sample data is an explicit action.
 */
const KEY = "vastu-ready:demo-anchor:v1";
const HOUR = 3_600_000;

export function demoAnchor(): number {
  const now = Date.now();
  try {
    const v = Number(window.localStorage.getItem(KEY));
    if (Number.isFinite(v) && v > 0 && v <= now + 5 * 60_000) return v;
    const fresh = Math.floor(now / HOUR) * HOUR;
    window.localStorage.setItem(KEY, String(fresh));
    return fresh;
  } catch {
    return Math.floor(now / HOUR) * HOUR;
  }
}

export function resetDemoAnchor(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing to reset */
  }
}

/** Query string for the activity endpoint. */
export function activityQuery(mode: "demo" | "live"): string {
  return mode === "demo" ? `mode=demo&anchor=${demoAnchor()}` : "mode=live";
}
