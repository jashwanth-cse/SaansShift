/** Shared strict validation for persisted drafts and the server brief boundary. */
import { z } from "zod";

const CommuteModeSchema = z.enum(["car", "bus", "walk", "metro"]);

/** Strict schema for household routine inputs shared across persisted drafts and API requests. */
export const HouseholdInputsSchema = z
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

/** Strict schema capturing user-applied walk, commute, and indoor selections. */
export const SelectionSchema = z
  .object({
    applyWalkShift: z.boolean(),
    selectedCommuteMode: CommuteModeSchema,
    selectedIndoorActionId: z
      .enum(["use_vented_exhaust", "reduce_indoor_combustion", "consider_hepa_cleaner"])
      .nullable(),
  })
  .strict();

/** Bounded structural contract shared by provider validation and browser response decoding. */
const ActionIdSchema = z.enum([
  "shift_walk",
  "indoor_postpone_walk",
  "switch_commute_bus",
  "switch_commute_walk",
  "use_vented_exhaust",
  "reduce_indoor_combustion",
  "consider_hepa_cleaner",
]);

const EvidenceIdSchema = z.enum([
  "ev_walk_proxy",
  "ev_walk_caution",
  "ev_pickup_fixed",
  "ev_commute_co2",
  "ev_indoor_exhaust",
  "ev_indoor_source",
  "ev_indoor_cleaner",
  "ev_forecast_mode",
]);

const ReasonKindSchema = z.enum([
  "exposure_reduction",
  "fixed_constraint",
  "caution_threshold",
  "commute_emissions",
  "vented_exhaust",
  "source_reduction",
  "filtration_support",
  "data_provenance",
]);

/** Strict schema validating structured AI brief responses before rendering. */
export const GeneratedBriefSchema = z.strictObject({
  actionOrder: z.array(ActionIdSchema).min(1).max(3),
  reasons: z
    .array(
      z.strictObject({
        actionId: ActionIdSchema,
        evidenceIds: z.array(EvidenceIdSchema).min(1).max(3),
        reasonKind: ReasonKindSchema,
        explanation: z.string().min(12).max(240),
      }),
    )
    .min(1)
    .max(3),
});
