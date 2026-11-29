import type { HouseholdInputs, IndoorAction } from "@/domain/types";

/**
 * Select ordered, source-backed indoor actions tailored to household ventilation,
 * particle air cleaner availability, combustion sources, and outdoor AQI elevation.
 */
export function selectIndoorActions(
  inputs: Pick<HouseholdInputs, "hasVentedExhaust" | "hasAirCleaner" | "usesIncenseOrSmoke">,
  outdoorElevated: boolean,
): { actions: IndoorAction[]; primary: IndoorAction } {
  const actions: IndoorAction[] = [];

  if (inputs.hasVentedExhaust) {
    actions.push({
      id: "use_vented_exhaust",
      title: "Run outdoor-vented kitchen exhaust while cooking",
      reason:
        "Cooking generates concentrated indoor fine particles; venting directly outdoors removes particles at the source without pulling smoky outdoor air across all rooms.",
      caveat: outdoorElevated
        ? "Avoid generic wide-open cross-ventilation while outdoor air is elevated; follow appliance instructions and keep exhaust running only during active cooking."
        : "Follow appliance instructions and verify the hood vents outdoors rather than recirculating.",
      impactDirection: "Expected direction: lowers indoor cooking particle buildup",
      sourceIds: ["epa_indoor_pm", "who_personal"],
      recommended: true,
    });
  } else {
    actions.push({
      id: "reduce_indoor_combustion",
      title: "Skip indoor incense/smoke and cover pans while cooking",
      reason:
        "Without an outdoor-vented kitchen exhaust, preventing indoor combustion particles (incense, dhoop, candles, high-smoke frying) is the main lever to limit indoor PM buildup.",
      caveat: outdoorElevated
        ? "Do not open windows broadly while outdoor modeled AQI is elevated; rely on source reduction and local official advisories."
        : "No indoor concentration sensor is connected; this guidance reduces added indoor particle sources.",
      impactDirection: "Expected direction: prevents avoidable indoor PM spikes",
      sourceIds: ["epa_indoor_pm", "who_personal"],
      recommended: true,
    });
  }

  actions.push({
    id: "consider_hepa_cleaner",
    title: inputs.hasAirCleaner
      ? "Run your particle air cleaner in the main occupied room"
      : "Consider a true HEPA particle air cleaner if available",
    reason: inputs.hasAirCleaner
      ? "A sized particle air cleaner with closed doors/windows helps capture fine particles that linger indoors when outdoor venting is limited."
      : "When outdoor air is smoky and cooking ventilation is limited, a properly sized mechanical particle cleaner (non-ozone-generating) helps lower indoor PM.",
    caveat:
      "Follow manufacturer room-size ratings and filter care; avoid ozone-generating air cleaners. No indoor concentration reduction percentage is claimed without indoor measurements.",
    impactDirection: "Expected direction: helps capture suspended indoor particles",
    sourceIds: ["epa_indoor_pm", "who_personal"],
    recommended: !inputs.hasVentedExhaust && inputs.hasAirCleaner,
  });

  if (inputs.hasVentedExhaust && inputs.usesIncenseOrSmoke) {
    actions.push({
      id: "reduce_indoor_combustion",
      title: "Pause indoor incense, dhoop, or candle burning today",
      reason:
        "Even with kitchen exhaust available, open combustion in living spaces adds fine particles directly into room air.",
      caveat: "Adopt where household routines allow; no indoor sensor reading is assumed.",
      impactDirection: "Expected direction: removes an added indoor PM source",
      sourceIds: ["epa_indoor_pm"],
      recommended: false,
    });
  }

  const primary = actions[0]!;
  return { actions, primary };
}
