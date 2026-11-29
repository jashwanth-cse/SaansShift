/** Historical direct operating CO2 estimates, kept independent of outdoor exposure. */
import { INPUT_LIMITS } from "@/domain/constants";
import type {
  CommuteComparison,
  CommuteMode,
  CommuteModeEstimate,
  HouseholdInputs,
} from "@/domain/types";

/**
 * India GHG Program Road Transport Technical Paper (Summary Tables):
 * - Petrol hatchback (<1,400 cc baseline): 0.130 kg CO2 / vehicle-km
 * - Intracity bus (excludes BRTS and intercity buses): 0.015161 kg CO2 / passenger-km
 */
/** Petrol hatchback baseline factor (<1,400 cc, kg CO2 per vehicle-km). */
export const CAR_HATCHBACK_KG_CO2_PER_VKM = 0.13;
/** Intracity bus operating factor (excludes BRTS/intercity buses, kg CO2 per passenger-km). */
export const INTRACITY_BUS_KG_CO2_PER_PKM = 0.015161;

const MODE_LABELS: Record<CommuteMode, string> = {
  car: "Petrol hatchback",
  bus: "Intracity bus",
  walk: "Walking",
  metro: "Metro / local rail",
};

function buildCommuteOptions(
  safeOneWayKm: number,
  safePassengers: number,
  safeBusOneWayKm: number,
  assumedSameBusDistance: boolean,
  availableSet: Set<CommuteMode>,
): { carCo2: number; options: CommuteModeEstimate[] } {
  const carCo2 = (2 * safeOneWayKm * CAR_HATCHBACK_KG_CO2_PER_VKM) / safePassengers;
  const busCo2 = 2 * safeBusOneWayKm * INTRACITY_BUS_KG_CO2_PER_PKM;

  const options: CommuteModeEstimate[] = [
    {
      mode: "car",
      label: MODE_LABELS.car,
      available: true,
      quantified: true,
      roundTripKgCo2: carCo2,
      oneWayKmUsed: safeOneWayKm,
      assumedSameDistance: false,
      qualitativeNote: `Baseline mode (${safePassengers} ${safePassengers === 1 ? "occupant" : "occupants"} including driver, ${safeOneWayKm} km one-way).`,
    },
    {
      mode: "bus",
      label: MODE_LABELS.bus,
      available: availableSet.has("bus"),
      quantified: true,
      roundTripKgCo2: busCo2,
      oneWayKmUsed: safeBusOneWayKm,
      assumedSameDistance: assumedSameBusDistance,
      qualitativeNote: assumedSameBusDistance
        ? `Assumes ${safeBusOneWayKm} km one-way (matching car distance; editable). Excludes BRTS/intercity buses.`
        : `Uses ${safeBusOneWayKm} km one-way bus route. Excludes BRTS/intercity buses.`,
    },
    {
      mode: "walk",
      label: MODE_LABELS.walk,
      available: availableSet.has("walk"),
      quantified: true,
      roundTripKgCo2: 0,
      oneWayKmUsed: safeOneWayKm,
      assumedSameDistance: false,
      qualitativeNote:
        "Zero direct tailpipe trip CO2 when marked feasible; does not imply lower personal outdoor PM2.5 exposure.",
    },
    {
      mode: "metro",
      label: MODE_LABELS.metro,
      available: availableSet.has("metro"),
      quantified: false,
      roundTripKgCo2: null,
      oneWayKmUsed: safeOneWayKm,
      assumedSameDistance: false,
      qualitativeNote:
        "Qualitative only: electricity grid factor varies by corridor and is not modeled in this v1 road-factor table.",
    },
  ];

  return { carCo2, options };
}

/** Compare available round-trip modes without hiding flat or increased emissions. */
export function computeCommuteComparison(
  inputs: HouseholdInputs,
  selectedModeRequested: CommuteMode,
): CommuteComparison {
  const safeOneWayKm = Math.max(0, Number.isFinite(inputs.oneWayKm) ? inputs.oneWayKm : 0);
  const safePassengers = Math.max(
    1,
    Math.min(
      INPUT_LIMITS.carPassengers.max,
      Math.round(Number.isFinite(inputs.carPassengers) ? inputs.carPassengers : 1),
    ),
  );
  const assumedSameBusDistance = inputs.busOneWayKm === null;
  const safeBusOneWayKm = Math.max(
    0,
    inputs.busOneWayKm !== null && Number.isFinite(inputs.busOneWayKm)
      ? inputs.busOneWayKm
      : safeOneWayKm,
  );
  const availableSet = new Set<CommuteMode>(["car", ...inputs.availableModes]);

  const { carCo2, options } = buildCommuteOptions(
    safeOneWayKm,
    safePassengers,
    safeBusOneWayKm,
    assumedSameBusDistance,
    availableSet,
  );

  // Preserve flat or worse alternatives so the user can inspect the actual comparison.
  const quantifiedAlternates = options
    .filter(
      (opt) => opt.mode !== "car" && opt.available && opt.quantified && opt.roundTripKgCo2 !== null,
    )
    .sort((a, b) => (a.roundTripKgCo2 ?? Infinity) - (b.roundTripKgCo2 ?? Infinity));
  const recommendedEstimate =
    quantifiedAlternates[0] ?? options.find((opt) => opt.mode !== "car" && opt.available) ?? null;

  const effectiveSelectedMode: CommuteMode = availableSet.has(selectedModeRequested)
    ? selectedModeRequested
    : "car";
  const selectedEstimate = options.find((opt) => opt.mode === effectiveSelectedMode) ?? options[0]!;
  const deltaKgCo2 =
    selectedEstimate.roundTripKgCo2 !== null ? carCo2 - selectedEstimate.roundTripKgCo2 : null;
  const percentChange = deltaKgCo2 !== null && carCo2 > 0 ? (deltaKgCo2 / carCo2) * 100 : null;

  return {
    baselineMode: "car",
    baselineKgCo2: carCo2,
    selectedMode: effectiveSelectedMode,
    selectedEstimate,
    recommendedMode: recommendedEstimate ? recommendedEstimate.mode : null,
    recommendedEstimate,
    deltaKgCo2,
    percentChange,
    options,
    applied: effectiveSelectedMode !== "car",
  };
}
