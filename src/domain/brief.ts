/** Deterministic explanations selected only from the planner's verified action facts. */
import type { FactActionEntry, FactBundle, GeneratedBrief, ReasonKind } from "@/domain/types";

const RULES_EXPLANATIONS: Record<FactActionEntry["actionId"], (chosen: boolean) => string> = {
  shift_walk: (chosen) =>
    chosen
      ? "You applied the lower-particulate walk window while keeping school pickup fixed."
      : "An eligible walk window lowers the modeled particulate-time proxy without moving school pickup.",
  indoor_postpone_walk: () =>
    "Caution rules or missing forecast coverage keep indoor or postponed activity primary while preserving school pickup.",
  switch_commute_bus: (chosen) =>
    chosen
      ? "Your selected intracity bus trip is compared with the car baseline using direct operating emissions per traveler."
      : "An intracity bus option is available to compare direct trip emissions against the car baseline.",
  switch_commute_walk: () =>
    "Walking has no direct vehicle tailpipe emissions; this comparison does not assess outdoor exposure.",
  use_vented_exhaust: () =>
    "Because outdoor-vented kitchen exhaust is available, running it during cooking removes particles at the source.",
  reduce_indoor_combustion: () =>
    "Reducing indoor smoke and incense sources limits avoidable indoor particulate buildup.",
  consider_hepa_cleaner: () =>
    "A non-ozone particle air cleaner helps capture suspended indoor fine particles when windows stay closed.",
};

/** Select reviewed prose from verified action state and an allowlisted explanation intent. */
export function getReviewedExplanation(action: FactActionEntry, reasonKind: ReasonKind): string {
  if (reasonKind === "fixed_constraint") {
    return "School pickup stays fixed; optional changes must fit around this essential event.";
  }
  if (reasonKind === "data_provenance") {
    return "Use the displayed forecast mode and coverage to interpret this comparison; regional model data cannot describe indoor or street-level conditions.";
  }
  return RULES_EXPLANATIONS[action.actionId](action.chosen);
}

function priorityScoreForRule(entry: FactActionEntry): number {
  if (entry.actionId === "indoor_postpone_walk") return 0;
  if (entry.actionId === "shift_walk") return entry.chosen ? 1 : 3;
  if (entry.actionId === "use_vented_exhaust" || entry.actionId === "reduce_indoor_combustion") {
    return 2;
  }
  if (entry.actionId === "switch_commute_bus" || entry.actionId === "switch_commute_walk") {
    return entry.chosen ? 2 : 4;
  }
  return 5;
}

/**
 * Deterministic rules-based brief using the exact same FactBundle allowed to Gemini.
 * Never invents numbers, times, or medical claims.
 */
export function buildRulesBrief(factBundle: FactBundle): GeneratedBrief {
  const selected = [...factBundle.actions]
    .sort((a, b) => priorityScoreForRule(a) - priorityScoreForRule(b))
    .slice(0, 3);

  return {
    actionOrder: selected.map((a) => a.actionId),
    reasons: selected.map((a) => ({
      actionId: a.actionId,
      evidenceIds: a.allowedEvidenceIds.slice(0, 2),
      reasonKind: a.allowedReasonKinds[0]!,
      explanation: getReviewedExplanation(a, a.allowedReasonKinds[0]!),
    })),
  };
}
