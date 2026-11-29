/** Gemini adapter: bounded calls, validated output, deduplication, and rules fallback. */
import { createHash } from "node:crypto";
import { GoogleGenAI, Type } from "@google/genai";
import { validateGeneratedBrief } from "@/server/brief-validation";
export { isSafeBriefExplanation, validateGeneratedBrief } from "@/server/brief-validation";
import { buildRulesBrief } from "@/domain/planner";
import { getReviewedExplanation } from "@/domain/brief";
import type { FactBundle, ReasonKind, ResolvedBrief } from "@/domain/types";

/** Hard deadline for grounded Gemini brief completion (ms). */
export const GEMINI_TIMEOUT_MS = 8_000;
/** Default server Gemini model identifier used when `GEMINI_MODEL` is unset. */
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

/** Clear generated brief state between isolated tests. */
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
      reviewedExplanations: Object.fromEntries(
        a.allowedReasonKinds.map((kind) => [kind, getReviewedExplanation(a, kind)]),
      ),
    })),
  };

  return [
    "You are an air-quality household decision editor for SaansShift.",
    "Rank up to 3 actions from eligibleActions in actionOrder and provide 1 grounded reason per action.",
    "STRICT RULES:",
    "1. Use ONLY actionId, reasonKind, and evidenceIds listed for each action in eligibleActions.",
    "2. If 'indoor_postpone_walk' is in eligibleActions, it MUST be first in actionOrder.",
    "3. Copy explanation EXACTLY from that action's reviewedExplanations entry for your chosen reasonKind. Do not write or modify prose. Your contribution is eligible action ranking and evidence-backed reason selection.",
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
              "Exact reviewedExplanations text for this action and selected reasonKind, copied without changes.",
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

interface GeminiOptions {
  apiKey?: string;
  modelId?: string;
  caller?: GeminiCaller;
  timeoutMs?: number;
  bypassCache?: boolean;
}

function resolveModelOutput(rawText: string, facts: FactBundle, modelId: string): ResolvedBrief {
  if (!rawText || rawText.length > MAX_RAW_BRIEF_CHARS) {
    return rulesFallbackResponse(
      facts,
      "Model output was empty or oversized; showing rules-based brief.",
    );
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawText);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return rulesFallbackResponse(
      facts,
      "Model output was not valid JSON; showing rules-based brief.",
    );
  }
  const validation = validateGeneratedBrief(parsedJson, facts);
  if (!validation.valid) {
    return rulesFallbackResponse(
      facts,
      `Model output failed grounding check (${validation.reason}); showing rules-based brief.`,
    );
  }
  return { generationMode: "gemini", modelId, brief: validation.brief };
}

function cacheValidatedBrief(cacheKey: string, result: ResolvedBrief): void {
  if (result.generationMode !== "gemini") return;
  if (briefCache.size >= BRIEF_CACHE_MAX_ENTRIES) {
    const oldestKey = briefCache.keys().next().value;
    if (oldestKey !== undefined) briefCache.delete(oldestKey);
  }
  briefCache.set(cacheKey, { result, storedAtMs: Date.now() });
}

async function runAttempt(
  facts: FactBundle,
  prompt: string,
  modelId: string,
  caller: GeminiCaller,
  timeoutMs: number,
): Promise<ResolvedBrief> {
  const controller = new AbortController();
  const timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
  let rejectOnAbort: () => void = () => undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      rejectOnAbort = () => reject(new Error("Gemini brief timed out"));
      controller.signal.addEventListener("abort", rejectOnAbort, { once: true });
    });
    const rawText = await Promise.race([caller(prompt, modelId, controller.signal), timeout]);
    return resolveModelOutput(rawText, facts, modelId);
  } catch (error) {
    const timedOut =
      controller.signal.aborted ||
      (error instanceof Error && error.message.toLowerCase().includes("timed out"));
    return rulesFallbackResponse(
      facts,
      timedOut
        ? "Gemini request timed out; showing rules-based brief."
        : "Gemini brief unavailable; showing grounded rules-based brief.",
    );
  } finally {
    clearTimeout(timeoutHandle);
    controller.signal.removeEventListener("abort", rejectOnAbort);
  }
}

function findCachedBrief(cacheKey: string): ResolvedBrief | Promise<ResolvedBrief> | undefined {
  const cached = briefCache.get(cacheKey);
  const ageMs = cached ? Date.now() - cached.storedAtMs : -1;
  if (cached && ageMs >= 0 && ageMs < BRIEF_CACHE_TTL_MS) return cached.result;
  return briefInFlight.get(cacheKey);
}

/** Generate a bounded, evidence-grounded brief or a deterministic rules fallback. */
export async function generateGroundedBrief(
  factBundle: FactBundle,
  options: GeminiOptions = {},
): Promise<ResolvedBrief> {
  const apiKey = options.apiKey ?? process.env.GEMINI_API_KEY?.trim() ?? "";
  const modelId = options.modelId ?? (process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL);
  if (!options.caller && !apiKey) {
    return rulesFallbackResponse(
      factBundle,
      "No server Gemini API key configured; showing grounded rules-based brief.",
    );
  }
  const prompt = buildGeminiPrompt(factBundle);
  const cacheKey =
    !options.caller && !options.bypassCache ? getBriefCacheKey(modelId, prompt) : null;
  const cached = cacheKey ? findCachedBrief(cacheKey) : undefined;
  if (cached) return cached;
  const caller =
    options.caller ?? ((text, model, signal) => callGeminiSdk(apiKey, model, text, signal));
  const attempt = runAttempt(
    factBundle,
    prompt,
    modelId,
    caller,
    options.timeoutMs ?? GEMINI_TIMEOUT_MS,
  );
  if (!cacheKey) return attempt;
  const pending = attempt
    .then((result) => {
      cacheValidatedBrief(cacheKey, result);
      return result;
    })
    .finally(() => briefInFlight.delete(cacheKey));
  briefInFlight.set(cacheKey, pending);
  return pending;
}

export type { ReasonKind };
