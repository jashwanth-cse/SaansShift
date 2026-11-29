/** Strict structural and semantic validation of untrusted Gemini responses. */
import { GeneratedBriefSchema } from "@/domain/validation";
import { getReviewedExplanation } from "@/domain/brief";
import type {
  ActionId,
  EvidenceId,
  FactBundle,
  FactActionEntry,
  GeneratedBrief,
} from "@/domain/types";

const UNSAFE_MEDICAL_RE =
  /\b(diagnos(e|is)|prescrib(e|ing)|cure|treat(ment|ing)?|safe|safely|harmless|risk.free|zero risk|no health risk|prevent(s|ing)? (asthma|cancer|disease)|asthma|cancer|medical advice|consult your doctor|clinically proven)\b/i;

const HTML_OR_SCRIPT_RE = /<[^>]+>|javascript:|https?:\/\//i;

/** Screen prose syntax; semantic acceptance additionally requires an exact reviewed template. */
export function isSafeBriefExplanation(text: string): boolean {
  const trimmed = text.normalize("NFKC").trim();
  if (trimmed.length < 12 || trimmed.length > 240) return false;
  if (HTML_OR_SCRIPT_RE.test(trimmed)) return false;
  if (UNSAFE_MEDICAL_RE.test(trimmed)) return false;

  const withoutChemSymbols = trimmed
    .replace(/\bPM\s*2\.5\b/gi, "PM")
    .replace(/PM₂\.₅/g, "PM")
    .replace(/\bCO2\b/gi, "CO")
    .replace(/CO₂/g, "CO");

  if (
    /\p{N}|\p{Cf}/u.test(withoutChemSymbols) ||
    /\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|percent|percentage|half|twice)\b/i.test(
      withoutChemSymbols,
    ) ||
    /\b(move|shift|reschedule|delay|skip)\s+(your\s+|the\s+)?(school\s+)?pickup\b/i.test(trimmed)
  ) {
    return false;
  }
  return true;
}

function validateActionOrder(
  candidate: GeneratedBrief,
  actions: Map<ActionId, FactActionEntry>,
): string | null {
  if (new Set(candidate.actionOrder).size !== candidate.actionOrder.length) {
    return "Duplicate actionId in actionOrder";
  }
  for (const id of candidate.actionOrder) {
    if (!actions.has(id)) return `Unknown or ineligible actionId: ${id}`;
  }
  if (actions.has("indoor_postpone_walk") && candidate.actionOrder[0] !== "indoor_postpone_walk") {
    return "Caution constraint action must stay primary in actionOrder";
  }
  if (candidate.reasons.length !== candidate.actionOrder.length) {
    return "Reasons count does not match actionOrder length";
  }
  return null;
}

function validateReason(
  reason: GeneratedBrief["reasons"][number],
  action: FactActionEntry,
): string | null {
  if (!action.allowedReasonKinds.includes(reason.reasonKind)) {
    return `Disallowed reasonKind '${reason.reasonKind}' for action '${reason.actionId}'`;
  }
  const uniqueEvidence = new Set<EvidenceId>(reason.evidenceIds);
  if (uniqueEvidence.size !== reason.evidenceIds.length) {
    return `Duplicate evidenceIds for action '${reason.actionId}'`;
  }
  for (const evidenceId of reason.evidenceIds) {
    if (!action.allowedEvidenceIds.includes(evidenceId)) {
      return `Evidence '${evidenceId}' is not scoped to action '${reason.actionId}'`;
    }
  }
  if (!isSafeBriefExplanation(reason.explanation)) {
    return `Explanation for '${reason.actionId}' contained disallowed numbers, links, or medical claims`;
  }
  if (reason.explanation !== getReviewedExplanation(action, reason.reasonKind)) {
    return `Explanation for '${reason.actionId}' did not match its reviewed explanation`;
  }
  return null;
}

function validateReasons(
  candidate: GeneratedBrief,
  actions: Map<ActionId, FactActionEntry>,
): string | null {
  const seen = new Set<ActionId>();
  for (const reason of candidate.reasons) {
    if (!candidate.actionOrder.includes(reason.actionId)) {
      return `Reason references actionId not in actionOrder: ${reason.actionId}`;
    }
    if (seen.has(reason.actionId)) return `Duplicate reason for actionId: ${reason.actionId}`;
    seen.add(reason.actionId);
    const error = validateReason(reason, actions.get(reason.actionId)!);
    if (error) return error;
  }
  return null;
}

/** Check eligibility, priority, evidence scope, and prose before displaying model output. */
export function validateGeneratedBrief(
  rawCandidate: unknown,
  factBundle: FactBundle,
): { valid: true; brief: GeneratedBrief } | { valid: false; reason: string } {
  const parsed = GeneratedBriefSchema.safeParse(rawCandidate);
  if (!parsed.success) return { valid: false, reason: "Response failed brief JSON schema" };
  const actions = new Map(factBundle.actions.map((action) => [action.actionId, action]));
  const error = validateActionOrder(parsed.data, actions) ?? validateReasons(parsed.data, actions);
  if (error) return { valid: false, reason: error };
  return {
    valid: true,
    brief: {
      actionOrder: parsed.data.actionOrder,
      reasons: parsed.data.reasons.map((reason) => ({
        ...reason,
        explanation: getReviewedExplanation(actions.get(reason.actionId)!, reason.reasonKind),
      })),
    },
  };
}
