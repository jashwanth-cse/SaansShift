/** Bounded facts and action scopes shared by Gemini and deterministic explanations. */
import { US_AQI_GENERAL_CAUTION } from "@/domain/constants";
import { formatMinRangeAsIst, formatUtcAsIstTimestamp } from "@/domain/time";
import { formatProxyIntOrDec, formatRounded } from "@/domain/format";
import type {
  CommuteComparison,
  EvidenceId,
  ExposureComparison,
  FactActionEntry,
  FactBundle,
  ForecastSnapshot,
  HouseholdInputs,
  IndoorAction,
} from "@/domain/types";

function buildFactsById(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  pickupTimeStr: string,
): Record<EvidenceId, string> {
  const walkBaseStr = formatMinRangeAsIst(
    exposure.baselineStartMin,
    inputs.walkDurationMin,
    dayOffset,
  );
  const walkCandStr = exposure.candidate
    ? formatMinRangeAsIst(exposure.candidate.startMin, inputs.walkDurationMin, dayOffset)
    : null;

  return {
    ev_walk_proxy:
      exposure.status === "comparable" && exposure.candidate && exposure.baselineProxy !== null
        ? `Walk PM2.5-time proxy compares ${formatProxyIntOrDec(exposure.baselineProxy)} ug*h/m3 (${walkBaseStr}) vs ${formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} ug*h/m3 (${walkCandStr}); ${exposure.applied ? "shift is currently applied." : "shift is previewed."}`
        : exposure.reason,
    ev_walk_caution: exposure.cautionPrimaryIndoor
      ? `Caution rule active (${inputs.preference === "extra_caution" ? "extra caution" : "general"}): ${exposure.reason}`
      : `Candidate window modeled US AQI is ${exposure.candidate?.maxUsAqi ?? "not elevated"} (<${US_AQI_GENERAL_CAUTION} threshold for general profile).`,
    ev_pickup_fixed: `School pickup at ${pickupTimeStr} is locked and excluded from candidate walk intervals.`,
    ev_commute_co2:
      commute.selectedEstimate.quantified && commute.selectedEstimate.roundTripKgCo2 !== null
        ? `Round-trip commute CO2 compares ${formatRounded(commute.baselineKgCo2, 2)} kg CO2 (car) vs ${formatRounded(commute.selectedEstimate.roundTripKgCo2, 2)} kg CO2 (${commute.selectedEstimate.label}) per traveler.`
        : `Selected mode (${commute.selectedEstimate.label}) has qualitative emissions note only; car baseline is ${formatRounded(commute.baselineKgCo2, 2)} kg CO2.`,
    ev_indoor_exhaust: inputs.hasVentedExhaust
      ? "Household reports outdoor-vented kitchen exhaust available during cooking."
      : "Household reports no outdoor-vented kitchen exhaust; source reduction is prioritized instead.",
    ev_indoor_source:
      "EPA indoor PM guidance supports reducing open indoor combustion (incense/candles) and smoke-heavy cooking when outdoor venting is limited.",
    ev_indoor_cleaner: inputs.hasAirCleaner
      ? "Household reports a particle air cleaner available for the main occupied room."
      : "Household does not report a particle air cleaner; option remains informational.",
    ev_forecast_mode:
      snapshot.mode === "fixture"
        ? `Synthetic Delhi demo scenario (${snapshot.version}), non-live data.`
        : `Data mode: ${snapshot.mode} (${snapshot.provider}, ~45 km regional grid, fetched ${formatUtcAsIstTimestamp(snapshot.fetchedAtMs)}).`,
  };
}

function buildWalkActionEntry(
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  factsById: Record<EvidenceId, string>,
): FactActionEntry {
  const walkCandStr = exposure.candidate
    ? formatMinRangeAsIst(exposure.candidate.startMin, inputs.walkDurationMin, dayOffset)
    : null;

  if (exposure.status === "comparable" && exposure.candidate?.eligibleToApply) {
    return {
      actionId: "shift_walk",
      title: `Move flexible walk to ${walkCandStr}`,
      chosen: exposure.applied,
      allowedReasonKinds: ["exposure_reduction", "fixed_constraint", "data_provenance"],
      allowedEvidenceIds: ["ev_walk_proxy", "ev_pickup_fixed", "ev_forecast_mode"],
      summaryFact: factsById.ev_walk_proxy,
    };
  }

  return {
    actionId: "indoor_postpone_walk",
    title: "Keep flexible walk indoors or postpone",
    chosen: true,
    allowedReasonKinds: ["caution_threshold", "fixed_constraint", "data_provenance"],
    allowedEvidenceIds: ["ev_walk_caution", "ev_pickup_fixed", "ev_forecast_mode"],
    summaryFact: factsById.ev_walk_caution,
  };
}

function buildCommuteActionEntry(
  commute: CommuteComparison,
  factsById: Record<EvidenceId, string>,
): FactActionEntry | null {
  if (commute.recommendedMode === "bus" || commute.selectedMode === "bus") {
    return {
      actionId: "switch_commute_bus",
      title: "Compare or switch round trip to intracity bus",
      chosen: commute.selectedMode === "bus",
      allowedReasonKinds: ["commute_emissions", "data_provenance"],
      allowedEvidenceIds: ["ev_commute_co2", "ev_forecast_mode"],
      summaryFact: factsById.ev_commute_co2,
    };
  }
  if (commute.recommendedMode === "walk" || commute.selectedMode === "walk") {
    return {
      actionId: "switch_commute_walk",
      title: "Compare walking for feasible short commute",
      chosen: commute.selectedMode === "walk",
      allowedReasonKinds: ["commute_emissions", "caution_threshold"],
      allowedEvidenceIds: ["ev_commute_co2", "ev_walk_caution"],
      summaryFact: factsById.ev_commute_co2,
    };
  }
  return null;
}

function buildIndoorActionEntries(
  inputs: HouseholdInputs,
  primaryIndoorAction: IndoorAction,
  indoorActions: IndoorAction[],
  factsById: Record<EvidenceId, string>,
  currentCount: number,
): FactActionEntry[] {
  const entries: FactActionEntry[] = [
    primaryIndoorAction.id === "use_vented_exhaust"
      ? {
          actionId: "use_vented_exhaust",
          title: primaryIndoorAction.title,
          chosen: true,
          allowedReasonKinds: ["vented_exhaust", "source_reduction"],
          allowedEvidenceIds: ["ev_indoor_exhaust", "ev_indoor_source"],
          summaryFact: factsById.ev_indoor_exhaust,
        }
      : {
          actionId: "reduce_indoor_combustion",
          title: primaryIndoorAction.title,
          chosen: true,
          allowedReasonKinds: ["source_reduction", "caution_threshold"],
          allowedEvidenceIds: ["ev_indoor_exhaust", "ev_indoor_source", "ev_walk_caution"],
          summaryFact: factsById.ev_indoor_source,
        },
  ];

  if (
    indoorActions.some((a) => a.id === "consider_hepa_cleaner") &&
    currentCount + entries.length < 4
  ) {
    entries.push({
      actionId: "consider_hepa_cleaner",
      title: "Particle air cleaner support",
      chosen: inputs.hasAirCleaner,
      allowedReasonKinds: ["filtration_support"],
      allowedEvidenceIds: ["ev_indoor_cleaner", "ev_indoor_exhaust"],
      summaryFact: factsById.ev_indoor_cleaner,
    });
  }

  return entries;
}

function buildFactActionEntries(
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  primaryIndoorAction: IndoorAction,
  indoorActions: IndoorAction[],
  factsById: Record<EvidenceId, string>,
): FactActionEntry[] {
  const actions: FactActionEntry[] = [buildWalkActionEntry(inputs, dayOffset, exposure, factsById)];
  const commuteEntry = buildCommuteActionEntry(commute, factsById);
  if (commuteEntry) actions.push(commuteEntry);
  actions.push(
    ...buildIndoorActionEntries(
      inputs,
      primaryIndoorAction,
      indoorActions,
      factsById,
      actions.length,
    ),
  );
  return actions;
}

/**
 * Constructs the bounded, citation-indexed FactBundle passed to Gemini or the rules fallback.
 */
export function buildFactBundle(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  primaryIndoorAction: IndoorAction,
  indoorActions: IndoorAction[],
): FactBundle {
  const pickupTimeStr = formatMinRangeAsIst(
    inputs.pickupStartMin,
    inputs.pickupDurationMin,
    dayOffset,
  );
  const factsById = buildFactsById(snapshot, inputs, dayOffset, exposure, commute, pickupTimeStr);
  const actions = buildFactActionEntries(
    inputs,
    dayOffset,
    exposure,
    commute,
    primaryIndoorAction,
    indoorActions,
    factsById,
  );

  return {
    cityLabel: snapshot.cityLabel,
    dataMode: snapshot.mode,
    preference: inputs.preference,
    fixedEvents: [`School pickup (${pickupTimeStr})`],
    metricIds: ["pm25_time_proxy_ug_h_m3", "commute_round_trip_kg_co2"],
    sourceIds: [
      "open_meteo",
      "cpcb_aqi",
      "airnow_aqi",
      "who_personal",
      "epa_indoor_pm",
      "india_ghg",
    ],
    actions,
    factsById,
  };
}
