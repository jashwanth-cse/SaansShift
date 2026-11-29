/** Runtime boundaries for browser storage and same-origin forecast responses. */
import { z } from "zod";
import { GeneratedBriefSchema, HouseholdInputsSchema, SelectionSchema } from "@/domain/validation";

const CitySchema = z.enum(["delhi", "noida", "gurugram", "lucknow", "chennai"]);
const TimestampSchema = z.number().finite().min(0).max(8_640_000_000_000_000);

/** Versioned local drafts must pass the same input constraints as API requests. */
export const PersistedDraftSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(["fixture", "live"]),
    fixtureVariant: z.enum(["oracle", "high_aqi", "missing_hour"]),
    cityId: CitySchema,
    dayOffset: z.union([z.literal(0), z.literal(1)]),
    inputs: HouseholdInputsSchema,
    selection: SelectionSchema,
  })
  .strict()
  .refine((draft) => draft.cityId === draft.inputs.cityId)
  .refine((draft) => draft.mode !== "fixture" || draft.cityId === "delhi");

/** Validate external forecast structure before passing it to the pure planner. */
export const ForecastSnapshotSchema = z.object({
  mode: z.enum(["fixture", "fresh", "stale", "unavailable"]),
  cityId: CitySchema,
  cityLabel: z.string().min(1).max(100),
  provider: z.string().max(200),
  resolution: z.string().max(300),
  fetchedAtMs: TimestampSchema.nullable(),
  validFromMs: TimestampSchema.nullable(),
  validToMs: TimestampSchema.nullable(),
  referenceNowMs: TimestampSchema,
  version: z.string().min(1).max(160),
  fixtureVariant: z.enum(["oracle", "high_aqi", "missing_hour"]).optional(),
  reason: z.string().max(1000).optional(),
  hourly: z
    .array(
      z.object({
        timeMs: TimestampSchema,
        pm25: z.number().finite().min(0).nullable(),
        usAqi: z.number().finite().min(0).nullable(),
      }),
    )
    .max(168),
});

/** Validate every response field the UI consumes before committing an explanation or plan. */
export const BriefResponseSchema = z
  .object({
    status: z.enum(["ok", "plan_changed"]),
    draftRevision: z.number().int().min(0).max(1_000_000),
    planChangedFromDraft: z.boolean(),
    planChangeNotice: z.string().max(1000).nullable(),
    plan: z.object({
      snapshot: ForecastSnapshotSchema.omit({ hourly: true }).extend({
        hourlyCount: z.number().int().min(0).max(168),
      }),
      hourly: ForecastSnapshotSchema.shape.hourly,
      selection: SelectionSchema,
    }),
    briefResult: z.object({
      generationMode: z.enum(["gemini", "rules"]),
      modelId: z.string().min(1).max(160).optional(),
      fallbackReason: z.string().max(1000).optional(),
      brief: GeneratedBriefSchema,
    }),
  })
  .refine((response) => response.plan.snapshot.hourlyCount === response.plan.hourly.length)
  .refine(
    (response) => response.status === (response.planChangedFromDraft ? "plan_changed" : "ok"),
  );
