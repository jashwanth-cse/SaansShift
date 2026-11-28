import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import type { DraftSelection, ForecastSnapshot, HouseholdInputs } from "@/domain/types";
import { fetchCityForecast } from "@/server/forecast";
import { generateGroundedBrief } from "@/server/gemini";
import { MemoryRateLimiter, getClientRateLimitKey } from "@/server/rate-limit";

export const dynamic = "force-dynamic";

const briefLimiter = new MemoryRateLimiter({ maxRequests: 30, windowMs: 60_000 });

const CommuteModeSchema = z.enum(["car", "bus", "walk", "metro"]);

const HouseholdInputsSchema = z
  .object({
    cityId: z.enum(["delhi", "noida", "gurugram", "lucknow", "chennai"]),
    preference: z.enum(["general", "extra_caution"]),
    walkStartMin: z.number().int().min(0).max(2880),
    walkDurationMin: z.number().int().min(15).max(240),
    walkWindowStartMin: z.number().int().min(0).max(2880),
    walkWindowEndMin: z.number().int().min(0).max(2880),
    pickupStartMin: z.number().int().min(0).max(2880),
    pickupDurationMin: z.number().int().min(5).max(180),
    oneWayKm: z.number().finite().min(0.1).max(200),
    busOneWayKm: z.number().finite().min(0.1).max(200).nullable(),
    carPassengers: z.number().int().min(1).max(6),
    availableModes: z.array(CommuteModeSchema).min(1).max(4),
    hasVentedExhaust: z.boolean(),
    hasAirCleaner: z.boolean(),
    usesIncenseOrSmoke: z.boolean(),
  })
  .strict()
  .refine((v) => v.walkWindowEndMin >= v.walkWindowStartMin, {
    message: "walkWindowEndMin must be >= walkWindowStartMin",
  });

const SelectionSchema = z
  .object({
    applyWalkShift: z.boolean(),
    selectedCommuteMode: CommuteModeSchema,
    selectedIndoorActionId: z
      .enum([
        "use_vented_exhaust",
        "reduce_indoor_combustion",
        "consider_hepa_cleaner",
      ])
      .nullable(),
  })
  .strict();

const BriefRequestSchema = z
  .object({
    mode: z.enum(["fixture", "live"]),
    fixtureVariant: z.enum(["oracle", "high_aqi", "missing_hour"]).optional().default("oracle"),
    dayOffset: z.union([z.literal(0), z.literal(1)]).optional().default(0),
    draftRevision: z.number().int().min(0).max(1_000_000).optional().default(0),
    forecastVersion: z.string().max(160).optional(),
    inputs: HouseholdInputsSchema,
    selection: SelectionSchema,
  })
  .strict();

const MAX_BRIEF_BODY_BYTES = 16_384;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const secFetchSite = request.headers.get("sec-fetch-site")?.toLowerCase();
  if (secFetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site requests are not permitted." },
      { status: 403 },
    );
  }

  const contentType = request.headers.get("content-type");
  if (contentType && !contentType.toLowerCase().includes("application/json")) {
    return NextResponse.json(
      { error: "Unsupported Content-Type; expected application/json." },
      { status: 415 },
    );
  }

  const declaredLen = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLen) && declaredLen > MAX_BRIEF_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  const clientKey = getClientRateLimitKey(request.headers);
  const rate = briefLimiter.check(clientKey);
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

  let rawBody = "";
  try {
    rawBody = await request.text();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (Buffer.byteLength(rawBody, "utf8") > MAX_BRIEF_BODY_BYTES) {
    return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Malformed JSON" }, { status: 400 });
  }

  const parsed = BriefRequestSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid household planning parameters" },
      { status: 400 },
    );
  }

  const { mode, fixtureVariant, dayOffset, draftRevision, forecastVersion, inputs, selection } =
    parsed.data;

  const typedInputs: HouseholdInputs = inputs;
  const typedSelection: DraftSelection = selection;

  const snapshot: ForecastSnapshot =
    mode === "fixture"
      ? getDelhiFixtureSnapshot(fixtureVariant)
      : await fetchCityForecast(typedInputs.cityId);

  let plan = computeHouseholdPlan(snapshot, typedInputs, typedSelection, dayOffset);
  let planChangedFromDraft = false;
  let planChangeNotice: string | null = null;

  if (typedSelection.applyWalkShift && !plan.exposure.applied) {
    planChangedFromDraft = true;
    planChangeNotice =
      "Updated forecast conditions no longer qualify for the previously selected walk shift; returning the updated plan.";
    plan = computeHouseholdPlan(
      snapshot,
      typedInputs,
      { ...typedSelection, applyWalkShift: false },
      dayOffset,
    );
  } else if (
    mode === "live" &&
    forecastVersion &&
    forecastVersion !== snapshot.version
  ) {
    planChangedFromDraft = true;
    planChangeNotice =
      "Live forecast updated during brief generation; metrics reflect the latest snapshot.";
  }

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
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
