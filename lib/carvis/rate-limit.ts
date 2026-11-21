/** Rate limit en memoria (best-effort por instancia serverless). Suficiente como primera barrera anti-abuso. */

interface Entry {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Entry>();
const MAX_ENTRIES = 5_000;

export function rateLimit(name: string, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const composite = `${name}:${key}`;
  const current = buckets.get(composite);

  if (!current || now >= current.resetAt) {
    if (buckets.size >= MAX_ENTRIES) buckets.clear();
    buckets.set(composite, { count: 1, resetAt: now + windowMs });
    return true;
  }

  if (current.count >= max) return false;

  current.count += 1;
  return true;
}

export function clientIp(headers: Headers): string {
  return (
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}
