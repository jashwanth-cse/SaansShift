import { createHash } from "node:crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { z } from "zod";
import { buildRulesBrief } from "@/domain/planner";
import type {
  ActionId,
  EvidenceId,
  FactBundle,
  GeneratedBrief,
  ReasonKind,
  ResolvedBrief,
} from "@/domain/types";

export const GEMINI_TIMEOUT_MS = 8_000;
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const BRIEF_CACHE_TTL_MS = 10 * 60_000;
const BRIEF_CACHE_MAX_ENTRIES = 64;

interface BriefCacheEntry {
  result: ResolvedBrief;
  storedAtMs: number;
}

const aiClientCache = new Map<string, GoogleGenAI>();
const briefCache = new Map<string, BriefCacheEntry>();
const briefInFlight = new Map<string, Promise<ResolvedBrief>>();

export function resetBriefCacheForTests(): void {
  briefCache.clear();
  briefInFlight.clear();
}

function getGenAiClient(apiKey: string): GoogleGenAI {
  let client = aiClientCache.get(apiKey);
  if (!client) {
    if (aiClientCache.size >= 8) {
      aiClientCache.clear();
    }
    client = new GoogleGenAI({ apiKey });
    aiClientCache.set(apiKey, client);
  }
  return client;
}

function getBriefCacheKey(modelId: string, prompt: string): string {
  return createHash("sha256").update(modelId).update("\n").update(prompt).digest("hex");
}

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

const BriefSchema = z.object({
  actionOrder: z.array(ActionIdSchema).min(1).max(3),
  reasons: z
    .array(
      z.object({
        actionId: ActionIdSchema,
        evidenceIds: z.array(EvidenceIdSchema).min(1).max(3),
        reasonKind: ReasonKindSchema,
        explanation: z.string().min(12).max(240),
      }),
    )
    .min(1)
    .max(3),
});

const UNSAFE_MEDICAL_RE =
  /\b(diagnos(e|is)|prescrib(e|ing)|cure|treat(ment|ing)?|safe to breathe|guaranteed safe|zero risk|no health risk|medical advice|consult your doctor|clinically proven)\b/i;

const HTML_OR_SCRIPT_RE = /<[^>]+>|javascript:|https?:\/\//i;

export function isSafeBriefExplanation(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 12 || trimmed.length > 240) return false;
  if (HTML_OR_SCRIPT_RE.test(trimmed)) return false;
  if (UNSAFE_MEDICAL_RE.test(trimmed)) return false;

  const withoutChemSymbols = trimmed
    .replace(/\bPM\s*2\.5\b/gi, "PM")
    .replace(/PM₂\.₅/g, "PM")
    .replace(/\bCO2\b/gi, "CO")
    .replace(/CO₂/g, "CO");

  if (/\d/.test(withoutChemSymbols)) {
    return false;
  }
  return true;
}

export function validateGeneratedBrief(
  rawCandidate: unknown,
  factBundle: FactBundle,
): { valid: true; brief: GeneratedBrief } | { valid: false; reason: string } {
  const parsed = BriefSchema.safeParse(rawCandidate);
  if (!parsed.success) {
    return { valid: false, reason: "Response failed brief JSON schema" };
  }

  const candidate = parsed.data;
  const uniqueOrder = new Set<ActionId>(candidate.actionOrder);
  if (uniqueOrder.size !== candidate.actionOrder.length) {
    return { valid: false, reason: "Duplicate actionId in actionOrder" };
  }

  const factActionMap = new Map(factBundle.actions.map((a) => [a.actionId, a]));

  for (const id of candidate.actionOrder) {
    if (!factActionMap.has(id)) {
      return { valid: false, reason: `Unknown or ineligible actionId: ${id}` };
    }
  }

  const hasCautionConstraint = factActionMap.has("indoor_postpone_walk");
  if (hasCautionConstraint && candidate.actionOrder[0] !== "indoor_postpone_walk") {
    return {
      valid: false,
      reason: "Caution constraint action must stay primary in actionOrder",
    };
  }

  if (candidate.reasons.length !== candidate.actionOrder.length) {
    return {
      valid: false,
      reason: "Reasons count does not match actionOrder length",
    };
  }

  const seenReasonActions = new Set<ActionId>();
  for (const reason of candidate.reasons) {
    if (!uniqueOrder.has(reason.actionId)) {
      return {
        valid: false,
        reason: `Reason references actionId not in actionOrder: ${reason.actionId}`,
      };
    }
    if (seenReasonActions.has(reason.actionId)) {
      return {
        valid: false,
        reason: `Duplicate reason for actionId: ${reason.actionId}`,
      };
    }
    seenReasonActions.add(reason.actionId);

    const factAction = factActionMap.get(reason.actionId)!;
    if (!factAction.allowedReasonKinds.includes(reason.reasonKind)) {
      return {
        valid: false,
        reason: `Disallowed reasonKind '${reason.reasonKind}' for action '${reason.actionId}'`,
      };
    }

    const uniqueEvidence = new Set<EvidenceId>(reason.evidenceIds);
    if (uniqueEvidence.size !== reason.evidenceIds.length) {
      return {
        valid: false,
        reason: `Duplicate evidenceIds for action '${reason.actionId}'`,
      };
    }
    for (const evId of reason.evidenceIds) {
      if (!factAction.allowedEvidenceIds.includes(evId)) {
        return {
          valid: false,
          reason: `Evidence '${evId}' is not scoped to action '${reason.actionId}'`,
        };
      }
    }

    if (!isSafeBriefExplanation(reason.explanation)) {
      return {
        valid: false,
        reason: `Explanation for '${reason.actionId}' contained disallowed numbers, links, or medical claims`,
      };
    }
  }

  return { valid: true, brief: candidate };
}

export type GeminiCaller = (
  prompt: string,
  modelId: string,
  signal: AbortSignal,
) => Promise<string>;

function buildGeminiPrompt(factBundle: FactBundle): string {
  const compactFacts = {
    city: factBundle.cityLabel,
    dataMode: factBundle.dataMode,
    preference: factBundle.preference,
    fixedEvents: factBundle.fixedEvents,
    eligibleActions: factBundle.actions.map((a) => ({
      actionId: a.actionId,
      title: a.title,
      chosen: a.chosen,
      allowedReasonKinds: a.allowedReasonKinds,
      allowedEvidenceIds: a.allowedEvidenceIds,
      fact: a.summaryFact,
    })),
  };

  return [
    "You are an air-quality household decision editor for SaansShift.",
    "Rank up to 3 actions from eligibleActions in actionOrder and provide 1 grounded reason per action.",
    "STRICT RULES:",
    "1. Use ONLY actionId, reasonKind, and evidenceIds listed for each action in eligibleActions.",
    "2. If 'indoor_postpone_walk' is in eligibleActions, it MUST be first in actionOrder.",
    "3. Keep explanations plain text, concise (1 sentence, under 200 chars), with NO digits/numbers/percentages/clock times (only 'PM2.5' or 'CO2' if needed) and NO medical advice or safety guarantees.",
    "4. Respect fixed events (never suggest moving school pickup).",
    "",
    "FACT BUNDLE JSON:",
    JSON.stringify(compactFacts),
  ].join("\n");
}

const GEMINI_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    actionOrder: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "Up to 3 unique eligible actionIds ordered by priority.",
    },
    reasons: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          actionId: { type: Type.STRING },
          evidenceIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          reasonKind: { type: Type.STRING },
          explanation: {
            type: Type.STRING,
            description:
              "Short 1-sentence plain text explanation with no numeric figures, times, URLs, or medical guarantees.",
          },
        },
        required: ["actionId", "evidenceIds", "reasonKind", "explanation"],
      },
    },
  },
  required: ["actionOrder", "reasons"],
};

const MAX_RAW_BRIEF_CHARS = 4_000;

function rulesFallbackResponse(factBundle: FactBundle, fallbackReason: string): ResolvedBrief {
  return {
    generationMode: "rules",
    fallbackReason,
    brief: buildRulesBrief(factBundle),
  };
}

async function callGeminiSdk(
  apiKey: string,
  modelId: string,
  prompt: string,
  signal: AbortSignal,
): Promise<string> {
  const ai = getGenAiClient(apiKey);
  const response = await ai.models.generateContent({
    model: modelId,
    contents: prompt,
    config: {
      responseMimeType: "application/json",
      responseSchema: GEMINI_RESPONSE_SCHEMA,
      temperature: 0.2,
      maxOutputTokens: 500,
      abortSignal: signal,
    },
  });
  return response.text ?? "";
}

/**
 * Generates an action-prioritized, evidence-grounded brief using Gemini structured JSON output,
 * enforcing strict schema/safety validation and falling back deterministically to rules.
 */
export async function generateGroundedBrief(
  factBundle: FactBundle,
  options: {
    apiKey?: string;
    modelId?: string;
    caller?: GeminiCaller;
    timeoutMs?: number;
    bypassCache?: boolean;
  } = {},
): Promise<ResolvedBrief> {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
  const modelId = options.modelId ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  const timeoutMs = options.timeoutMs ?? GEMINI_TIMEOUT_MS;

  if (!options.caller && !apiKey) {
    return rulesFallbackResponse(
      factBundle,
      "No server Gemini API key configured; showing grounded rules-based brief.",
    );
  }

  const prompt = buildGeminiPrompt(factBundle);
  const useCache = !options.caller && !options.bypassCache;
  const cacheKey = useCache ? getBriefCacheKey(modelId, prompt) : null;

  if (cacheKey) {
    const cached = briefCache.get(cacheKey);
    if (cached && Date.now() - cached.storedAtMs < BRIEF_CACHE_TTL_MS) {
      return cached.result;
    }
    const existingFlight = briefInFlight.get(cacheKey);
    if (existingFlight) {
      return existingFlight;
    }
  }

  const runAttempt = async (): Promise<ResolvedBrief> => {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const rawTextPromise = options.caller
        ? options.caller(prompt, modelId, controller.signal)
        : callGeminiSdk(apiKey, modelId, prompt, controller.signal);

      const timeoutPromise = new Promise<never>((_, reject) => {
        controller.signal.addEventListener(
          "abort",
          () => reject(new Error("Gemini brief timed out")),
          { once: true },
        );
      });

      const rawText = await Promise.race([rawTextPromise, timeoutPromise]);
      if (!rawText || rawText.length > MAX_RAW_BRIEF_CHARS) {
        return rulesFallbackResponse(
          factBundle,
          "Model output was empty or oversized; showing rules-based brief.",
        );
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        return rulesFallbackResponse(
          factBundle,
          "Model output was not valid JSON; showing rules-based brief.",
        );
      }

      const validation = validateGeneratedBrief(parsedJson, factBundle);
      if (!validation.valid) {
        return {
          generationMode: "rules",
          fallbackReason: `Model output failed grounding check (${validation.reason}); showing rules-based brief.`,
          brief: buildRulesBrief(factBundle),
        };
      }

      const resolved: ResolvedBrief = {
        generationMode: "gemini",
        modelId,
        brief: validation.brief,
      };
      if (cacheKey) {
        if (briefCache.size >= BRIEF_CACHE_MAX_ENTRIES) {
          const oldestKey = briefCache.keys().next().value;
          if (oldestKey !== undefined) {
            briefCache.delete(oldestKey);
          }
        }
        briefCache.set(cacheKey, { result: resolved, storedAtMs: Date.now() });
      }
      return resolved;
    } catch (err) {
      const message =
        err instanceof Error && err.message.toLowerCase().includes("timed out")
          ? "Gemini request timed out; showing rules-based brief."
          : "Gemini brief unavailable; showing grounded rules-based brief.";
      return {
        generationMode: "rules",
        fallbackReason: message,
        brief: buildRulesBrief(factBundle),
      };
    } finally {
      clearTimeout(timeoutHandle);
    }
  };

  if (cacheKey) {
    const promise = runAttempt().finally(() => {
      briefInFlight.delete(cacheKey);
    });
    briefInFlight.set(cacheKey, promise);
    return promise;
  }

  return runAttempt();
}

export type { ReasonKind };
