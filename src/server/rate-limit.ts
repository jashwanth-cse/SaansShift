interface RateBucket {
  count: number;
  resetAtMs: number;
}

export class MemoryRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(options: { maxRequests: number; windowMs: number; maxKeys?: number }) {
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.maxKeys = options.maxKeys ?? 512;
  }

  check(
    key: string,
    nowMs: number = Date.now(),
  ): {
    allowed: boolean;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const existing = this.buckets.get(key);
    if (!existing || nowMs >= existing.resetAtMs) {
      if (this.buckets.size >= this.maxKeys) {
        for (const [k, bucket] of this.buckets) {
          if (nowMs >= bucket.resetAtMs) {
            this.buckets.delete(k);
          }
        }
        if (this.buckets.size >= this.maxKeys) {
          const oldestKey = this.buckets.keys().next().value;
          if (oldestKey !== undefined) {
            this.buckets.delete(oldestKey);
          }
        }
      }
      this.buckets.set(key, { count: 1, resetAtMs: nowMs + this.windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: 0,
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: 0,
    };
  }

  clear(): void {
    this.buckets.clear();
  }
}

function sanitizeClientKey(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9.:_-]/g, "").slice(0, 64);
  return cleaned || "local";
}

/**
 * Extracts client IP conservatively behind reverse proxies (e.g. Cloud Run / GFE).
 * Edge proxies append the connecting client IP to the rightmost side of X-Forwarded-For,
 * preventing trivial client-side spoofing via prepended header values.
 */
export function getClientRateLimitKey(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const rightmost = parts[parts.length - 1];
    if (rightmost) {
      return sanitizeClientKey(rightmost);
    }
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return sanitizeClientKey(realIp);
  }
  return "local";
}
