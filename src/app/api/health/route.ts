import { NextResponse } from "next/server";

/** Report application readiness without revealing provider credentials or configuration. */
export async function GET(): Promise<NextResponse> {
  return NextResponse.json(
    {
      ok: true,
      service: "saansshift",
      timestamp: new Date().toISOString(),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
