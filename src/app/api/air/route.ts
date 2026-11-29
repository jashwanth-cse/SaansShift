import { NextRequest, NextResponse } from "next/server";
import { isAllowlistedCity } from "@/data/cities";
import { fetchCityForecast } from "@/server/forecast";
import { MemoryRateLimiter, getClientRateLimitKey } from "@/server/rate-limit";

/** Force dynamic route rendering for live per-city forecast requests. */
export const dynamic = "force-dynamic";

const airLimiter = new MemoryRateLimiter({ maxRequests: 60, windowMs: 60_000 });

/** Return a rate-limited, allowlisted city forecast with explicit provenance. */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const clientKey = getClientRateLimitKey(request.headers);
  const rate = airLimiter.check(clientKey);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before refreshing live forecast." },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      },
    );
  }

  const cityParam = request.nextUrl.searchParams.get("city") ?? "delhi";
  if (!isAllowlistedCity(cityParam)) {
    return NextResponse.json(
      { error: "Unsupported city. Choose delhi, noida, gurugram, lucknow, or chennai." },
      { status: 400 },
    );
  }

  const snapshot = await fetchCityForecast(cityParam);
  const status = snapshot.mode === "unavailable" ? 503 : 200;

  return NextResponse.json(snapshot, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
