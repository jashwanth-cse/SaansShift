/** Strict, bounded public contract for household brief requests. */
import { z } from "zod";

import { HouseholdInputsSchema, SelectionSchema } from "@/domain/validation";

/** Strict schema for incoming `POST /api/brief` request payloads. */
export const BriefRequestSchema = z
  .object({
    mode: z.enum(["fixture", "live"]),
    fixtureVariant: z.enum(["oracle", "high_aqi", "missing_hour"]).optional().default("oracle"),
    dayOffset: z
      .union([z.literal(0), z.literal(1)])
      .optional()
      .default(0),
    draftRevision: z.number().int().min(0).max(1_000_000).optional().default(0),
    forecastVersion: z.string().max(160).optional(),
    inputs: HouseholdInputsSchema,
    selection: SelectionSchema,
  })
  .strict();
