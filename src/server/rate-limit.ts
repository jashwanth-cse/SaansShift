/** Per-instance quotas with explicit, opt-in reverse-proxy identity trust. */
import { isIP } from "node:net";

interface RateBucket {
  count: number;
  resetAtMs: number;
}

/** Bounded per-instance fixed-window quota; active identities are never evicted. */
export class MemoryRateLimiter {
  private readonly buckets = new Map<string, RateBucket>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly maxKeys: number;

  /** Construct a limiter with positive integer quotas and capacity. */
  constructor(options: { maxRequests: number; windowMs: number; maxKeys?: number }) {
    for (const value of [options.maxRequests, options.windowMs, options.maxKeys ?? 512]) {
      if (!Number.isSafeInteger(value) || value <= 0) {
        throw new RangeError("Rate limiter options must be positive safe integers");
      }
    }
    this.maxRequests = options.maxRequests;
    this.windowMs = options.windowMs;
    this.maxKeys = options.maxKeys ?? 512;
  }

  /** Consume one request, or return a bounded retry delay without resetting its quota. */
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
          return {
            allowed: false,
            remaining: 0,
            retryAfterSeconds: Math.max(1, Math.ceil(this.windowMs / 1000)),
          };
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

  /** Clear quota state for isolated checks or an explicit administrative reset. */
  clear(): void {
    this.buckets.clear();
  }
}

/**
 * Default to one shared bucket: client-supplied forwarding headers are not identities.
 * Opt in only behind an ingress that appends the verified peer IP as the final XFF
 * entry and prevents direct access to this server. X-Real-IP is never trusted.
 */
export function getClientRateLimitKey(headers: Headers): string {
  if (process.env.TRUSTED_PROXY_MODE !== "xff-rightmost") return "local";
  const forwarded = headers.get("x-forwarded-for");
  const candidate = forwarded?.slice(forwarded.lastIndexOf(",") + 1).trim();
  return candidate && isIP(candidate) ? candidate : "local";
}
