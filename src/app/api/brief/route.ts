import { NextRequest, NextResponse } from "next/server";
import { BriefRequestSchema } from "@/server/brief-request";
import { readRequestJson, RequestBodyError } from "@/server/request-body";
import { getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import type {
  ComputedPlan,
  DraftSelection,
  ForecastSnapshot,
  HouseholdInputs,
} from "@/domain/types";
import { fetchCityForecast } from "@/server/forecast";
import { generateGroundedBrief } from "@/server/gemini";
import { MemoryRateLimiter, getClientRateLimitKey } from "@/server/rate-limit";

/** Force dynamic execution for stateful brief ranking and rate limiting. */
export const dynamic = "force-dynamic";

const briefLimiter = new MemoryRateLimiter({ maxRequests: 30, windowMs: 60_000 });
const MAX_BRIEF_BODY_BYTES = 16_384;

function validateBriefRequestHeaders(request: NextRequest): NextResponse | null {
  if (request.headers.get("sec-fetch-site")?.toLowerCase() === "cross-site") {
    return NextResponse.json({ error: "Cross-site requests are not permitted." }, { status: 403 });
  }
  const contentType = request.headers.get("content-type");
  if (contentType?.split(";", 1)[0]?.trim().toLowerCase() !== "application/json") {
    return NextResponse.json(
      { error: "Unsupported Content-Type; expected application/json." },
      { status: 415 },
    );
  }
  const declaredLen = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BRIEF_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }
  const rate = briefLimiter.check(getClientRateLimitKey(request.headers));
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before generating another brief." },
      {
        status: 429,
        headers: {
          "Retry-After": String(rate.retryAfterSeconds),
          "Cache-Control": "no-store",
        },
      },
    );
  }
  return null;
}

function reconcilePlanForServerSnapshot(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  selection: DraftSelection,
  dayOffset: 0 | 1,
  mode: "fixture" | "live",
  forecastVersion?: string,
): { plan: ComputedPlan; planChangedFromDraft: boolean; planChangeNotice: string | null } {
  let plan = computeHouseholdPlan(snapshot, inputs, selection, dayOffset);
  let planChangedFromDraft = false;
  let planChangeNotice: string | null = null;

  if (selection.applyWalkShift && !plan.exposure.applied) {
    planChangedFromDraft = true;
    planChangeNotice =
      "Updated forecast conditions no longer qualify for the previously selected walk shift; returning the updated plan.";
    plan = computeHouseholdPlan(
      snapshot,
      inputs,
      { ...selection, applyWalkShift: false },
      dayOffset,
    );
  } else if (mode === "live" && forecastVersion && forecastVersion !== snapshot.version) {
    planChangedFromDraft = true;
    planChangeNotice =
      "Live forecast updated during brief generation; metrics reflect the latest snapshot.";
  }

  return { plan, planChangedFromDraft, planChangeNotice };
}

/** Validate and rebuild a grounded plan before requesting a constrained explanation. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const headerRejection = validateBriefRequestHeaders(request);
  if (headerRejection) return headerRejection;

  let parsedJson: unknown;
  try {
    parsedJson = await readRequestJson(request, MAX_BRIEF_BODY_BYTES);
  } catch (error) {
    if (!(error instanceof RequestBodyError)) throw error;
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  const parsed = BriefRequestSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid household planning parameters" }, { status: 400 });
  }

  const { mode, fixtureVariant, dayOffset, draftRevision, forecastVersion, inputs, selection } =
    parsed.data;
  const snapshot: ForecastSnapshot =
    mode === "fixture"
      ? getDelhiFixtureSnapshot(fixtureVariant)
      : await fetchCityForecast(inputs.cityId);

  const { plan, planChangedFromDraft, planChangeNotice } = reconcilePlanForServerSnapshot(
    snapshot,
    inputs,
    selection,
    dayOffset,
    mode,
    forecastVersion,
  );
  const briefResult = await generateGroundedBrief(plan.factBundle);

  return NextResponse.json(
    {
      status: planChangedFromDraft ? "plan_changed" : "ok",
      draftRevision,
      plan,
      briefResult,
      planChangedFromDraft,
      planChangeNotice,
    },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}
