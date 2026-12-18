export interface RateLimitOptions {
  namespace: string;
  identifier: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface BucketEntry {
  timestamps: number[];
  windowMs: number;
}

const PRUNE_INTERVAL_MS = 60_000;
const MAX_BUCKETS = 10_000;

const globalStore = globalThis as unknown as {
  __touchlineRateLimitMap?: Map<string, BucketEntry>;
  __touchlineRateLimitLastPrune?: number;
};

const buckets =
  globalStore.__touchlineRateLimitMap ??
  (globalStore.__touchlineRateLimitMap = new Map<string, BucketEntry>());

let lastPruneAt = globalStore.__touchlineRateLimitLastPrune ?? Date.now();

function pruneBuckets(now: number) {
  if (now - lastPruneAt < PRUNE_INTERVAL_MS && buckets.size < MAX_BUCKETS) {
    return;
  }
  lastPruneAt = now;
  globalStore.__touchlineRateLimitLastPrune = now;

  for (const [key, entry] of buckets.entries()) {
    const cutoff = now - entry.windowMs;
    const active = entry.timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      buckets.delete(key);
    } else if (active.length !== entry.timestamps.length) {
      entry.timestamps = active;
    }
  }

  // Hard cap protection in case of extreme high-cardinality traffic
  if (buckets.size > MAX_BUCKETS) {
    const overflow = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkRateLimit({
  namespace,
  identifier,
  limit,
  windowMs,
}: RateLimitOptions): RateLimitResult {
  const now = Date.now();
  pruneBuckets(now);

  const key = `${namespace}:${identifier}`;
  const cutoff = now - windowMs;
  const existing = buckets.get(key);
  const timestamps = existing
    ? existing.timestamps.filter((ts) => ts > cutoff)
    : [];

  if (timestamps.length >= limit) {
    const oldest = timestamps[0] ?? now;
    const retryAfterMs = Math.max(1_000, oldest + windowMs - now);
    buckets.set(key, { timestamps, windowMs });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
    };
  }

  timestamps.push(now);
  buckets.set(key, { timestamps, windowMs });

  return {
    allowed: true,
    remaining: Math.max(0, limit - timestamps.length),
    retryAfterSeconds: 0,
  };
}
