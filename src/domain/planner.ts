import { selectIndoorActions } from "@/data/indoorCatalog";
import { computeCommuteComparison } from "@/domain/commute";
import { US_AQI_GENERAL_CAUTION } from "@/domain/constants";
import { buildExposureComparison } from "@/domain/exposure";
import { formatMinRangeAsIst, formatUtcAsIstTimestamp } from "@/domain/time";
import type {
  CommuteComparison,
  ComputedPlan,
  DraftSelection,
  EvidenceId,
  ExposureComparison,
  FactActionEntry,
  FactBundle,
  ForecastSnapshot,
  GeneratedBrief,
  HouseholdInputs,
  IndoorAction,
  ScheduleEvent,
} from "@/domain/types";

/**
 * Formats a finite number to `decimals` fixed decimal places, or `"Unknown"` if missing.
 */
export function formatRounded(value: number | null, decimals: number): string {
  if (value === null || !Number.isFinite(value)) return "Unknown";
  return value.toFixed(decimals);
}

/**
 * Formats an exposure proxy cleanly without unnecessary `.0` decimals.
 */
export function formatProxyIntOrDec(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "Unknown";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function buildTimelines(
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
): { baseline: ScheduleEvent[]; proposed: ScheduleEvent[] } {
  const commuteStart = Math.min(
    inputs.walkStartMin + inputs.walkDurationMin + 30,
    inputs.pickupStartMin - 60,
  );
  const fixedPickup = (note = "Locked fixed commitment — never moved"): ScheduleEvent => ({
    id: "pickup",
    title: "School pickup",
    kind: "fixed",
    fixed: true,
    startMin: inputs.pickupStartMin,
    durationMin: inputs.pickupDurationMin,
    note,
  });

  const baseline: ScheduleEvent[] = [
    {
      id: "walk",
      title: "Outdoor walk",
      kind: "flexible",
      fixed: false,
      startMin: inputs.walkStartMin,
      durationMin: inputs.walkDurationMin,
      note: `Flexible within ${formatMinRangeAsIst(
        inputs.walkWindowStartMin,
        inputs.walkWindowEndMin - inputs.walkWindowStartMin,
        dayOffset,
      )}`,
    },
    {
      id: "commute",
      title: `Commute (${commute.options[0]!.label})`,
      kind: "commute",
      fixed: false,
      startMin: commuteStart,
      durationMin: 45,
      note: `${inputs.oneWayKm} km each way (${inputs.carPassengers} ${
        inputs.carPassengers === 1 ? "occupant" : "occupants"
      })`,
    },
    fixedPickup(),
  ];

  const proposed: ScheduleEvent[] = [
    {
      id: "walk",
      title: exposure.applied
        ? "Outdoor walk (shifted)"
        : exposure.cautionPrimaryIndoor
          ? "Outdoor walk (indoor/postpone advised)"
          : "Outdoor walk (baseline time)",
      kind: "flexible",
      fixed: false,
      startMin: exposure.effectiveStartMin,
      durationMin: inputs.walkDurationMin,
      note: exposure.applied ? "Shifted to lower-PM2.5 window" : "Unchanged from baseline",
    },
    {
      id: "commute",
      title: commute.applied
        ? `Commute (${commute.selectedEstimate.label})`
        : `Commute (${commute.options[0]!.label})`,
      kind: "commute",
      fixed: false,
      startMin: commuteStart,
      durationMin: 45,
      note: commute.applied ? "Switched from petrol hatchback" : "Unchanged from baseline",
    },
    fixedPickup(),
  ];

  baseline.sort((a, b) => a.startMin - b.startMin);
  proposed.sort((a, b) => a.startMin - b.startMin);
  return { baseline, proposed };
}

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

function buildFactActionEntries(
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  primaryIndoorAction: IndoorAction,
  indoorActions: IndoorAction[],
  factsById: Record<EvidenceId, string>,
): FactActionEntry[] {
  const walkCandStr = exposure.candidate
    ? formatMinRangeAsIst(exposure.candidate.startMin, inputs.walkDurationMin, dayOffset)
    : null;
  const actions: FactActionEntry[] = [];

  if (exposure.status === "comparable" && exposure.candidate?.eligibleToApply) {
    actions.push({
      actionId: "shift_walk",
      title: `Move flexible walk to ${walkCandStr}`,
      chosen: exposure.applied,
      allowedReasonKinds: ["exposure_reduction", "fixed_constraint", "data_provenance"],
      allowedEvidenceIds: ["ev_walk_proxy", "ev_pickup_fixed", "ev_forecast_mode"],
      summaryFact: factsById.ev_walk_proxy,
    });
  } else {
    actions.push({
      actionId: "indoor_postpone_walk",
      title: "Keep flexible walk indoors or postpone",
      chosen: true,
      allowedReasonKinds: ["caution_threshold", "fixed_constraint", "data_provenance"],
      allowedEvidenceIds: ["ev_walk_caution", "ev_pickup_fixed", "ev_forecast_mode"],
      summaryFact: factsById.ev_walk_caution,
    });
  }

  if (commute.recommendedMode === "bus" || commute.selectedMode === "bus") {
    actions.push({
      actionId: "switch_commute_bus",
      title: "Compare or switch round trip to intracity bus",
      chosen: commute.selectedMode === "bus",
      allowedReasonKinds: ["commute_emissions", "data_provenance"],
      allowedEvidenceIds: ["ev_commute_co2", "ev_forecast_mode"],
      summaryFact: factsById.ev_commute_co2,
    });
  } else if (commute.recommendedMode === "walk" || commute.selectedMode === "walk") {
    actions.push({
      actionId: "switch_commute_walk",
      title: "Compare walking for feasible short commute",
      chosen: commute.selectedMode === "walk",
      allowedReasonKinds: ["commute_emissions", "caution_threshold"],
      allowedEvidenceIds: ["ev_commute_co2", "ev_walk_caution"],
      summaryFact: factsById.ev_commute_co2,
    });
  }

  if (primaryIndoorAction.id === "use_vented_exhaust") {
    actions.push({
      actionId: "use_vented_exhaust",
      title: primaryIndoorAction.title,
      chosen: true,
      allowedReasonKinds: ["vented_exhaust", "source_reduction"],
      allowedEvidenceIds: ["ev_indoor_exhaust", "ev_indoor_source"],
      summaryFact: factsById.ev_indoor_exhaust,
    });
  } else {
    actions.push({
      actionId: "reduce_indoor_combustion",
      title: primaryIndoorAction.title,
      chosen: true,
      allowedReasonKinds: ["source_reduction", "caution_threshold"],
      allowedEvidenceIds: ["ev_indoor_exhaust", "ev_indoor_source", "ev_walk_caution"],
      summaryFact: factsById.ev_indoor_source,
    });
  }

  if (indoorActions.some((a) => a.id === "consider_hepa_cleaner") && actions.length < 4) {
    actions.push({
      actionId: "consider_hepa_cleaner",
      title: "Particle air cleaner support",
      chosen: inputs.hasAirCleaner,
      allowedReasonKinds: ["filtration_support"],
      allowedEvidenceIds: ["ev_indoor_cleaner", "ev_indoor_exhaust"],
      summaryFact: factsById.ev_indoor_cleaner,
    });
  }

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

const RULES_EXPLANATIONS: Record<FactActionEntry["actionId"], (chosen: boolean) => string> = {
  shift_walk: (chosen) =>
    chosen
      ? "You applied the lower-particulate afternoon walk window while keeping school pickup fixed."
      : "An eligible afternoon walk window lowers modeled particulate exposure without moving school pickup.",
  indoor_postpone_walk: () =>
    "Caution rules or missing forecast coverage keep indoor or postponed activity primary while preserving school pickup.",
  switch_commute_bus: (chosen) =>
    chosen
      ? "Switching the round trip to an intracity bus reduces direct operating tailpipe emissions per traveler."
      : "An intracity bus option is available to compare lower direct trip emissions against solo car travel.",
  switch_commute_walk: () =>
    "Walking avoids direct vehicle tailpipe emissions for the commute when outdoor conditions permit.",
  use_vented_exhaust: () =>
    "Because outdoor-vented kitchen exhaust is available, running it during cooking removes particles at the source.",
  reduce_indoor_combustion: () =>
    "Without outdoor-vented exhaust, cutting indoor smoke and incense sources limits avoidable indoor particulate buildup.",
  consider_hepa_cleaner: () =>
    "A non-ozone particle air cleaner helps capture suspended indoor fine particles when windows stay closed.",
};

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
      explanation: RULES_EXPLANATIONS[a.actionId](a.chosen),
    })),
  };
}

/**
 * Generates a private-input-free neighborhood bulletin summarizing eligible guidance.
 */
export function buildCommunityNote(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  primaryIndoorAction: IndoorAction,
): string {
  const headerTag =
    snapshot.mode === "fixture"
      ? "[Demo scenario — synthetic Delhi winter data]"
      : `[${snapshot.cityLabel} — ${
          snapshot.mode === "fresh" ? "Live" : snapshot.mode === "stale" ? "Stale" : "Unavailable"
        } CAMS regional forecast]`;

  const lines: string[] = [`SaansShift Neighbourhood Note ${headerTag}`];

  if (exposure.status === "comparable" && exposure.candidate && exposure.baselineProxy !== null) {
    const baseRange = formatMinRangeAsIst(
      exposure.baselineStartMin,
      inputs.walkDurationMin,
      dayOffset,
    );
    const candRange = formatMinRangeAsIst(
      exposure.candidate.startMin,
      inputs.walkDurationMin,
      dayOffset,
    );
    if (exposure.cautionPrimaryIndoor) {
      lines.push(
        `• Outdoor routines: Modeled PM2.5 drops between ${baseRange} and ${candRange}, but modeled US AQI remains elevated for ${inputs.preference === "extra_caution" ? "extra-caution" : "general"} guidance—prefer indoor or postponed flexible walks.`,
      );
    } else {
      lines.push(
        `• Outdoor timing: Moving a flexible 30-min walk from ${baseRange} to ${candRange} shifts modeled exposure proxy from ${formatProxyIntOrDec(exposure.baselineProxy)} to ${formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} ug*h/m3 (${Math.round(exposure.percentLower ?? 0)}% lower), while fixed commitments stay unchanged.`,
      );
    }
  } else {
    lines.push(`• Outdoor timing: ${exposure.reason}`);
  }

  if (commute.recommendedEstimate && commute.recommendedEstimate.roundTripKgCo2 !== null) {
    const diff = commute.baselineKgCo2 - commute.recommendedEstimate.roundTripKgCo2;
    if (diff > 0) {
      lines.push(
        `• Commute option: Choosing ${commute.recommendedEstimate.label.toLowerCase()} over a petrol hatchback cuts modeled direct trip CO2 from ${formatRounded(commute.baselineKgCo2, 2)} to ${formatRounded(commute.recommendedEstimate.roundTripKgCo2, 2)} kg CO2 per traveler.`,
      );
    }
  }

  lines.push(`• Indoors: ${primaryIndoorAction.title}.`);
  lines.push(
    "Note: Regional ~45 km CAMS model data & India GHG illustrative factors; check official CPCB AQI and local advisories. No personal household details included.",
  );

  return lines.join("\n");
}

/**
 * Pure domain entrypoint that computes the complete household plan, timelines,
 * grounded FactBundle, and shareable community note without mutating baseline values.
 */
export function computeHouseholdPlan(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  selection: DraftSelection,
  dayOffset: 0 | 1 = 0,
): ComputedPlan {
  const exposure = buildExposureComparison(snapshot, inputs, dayOffset, selection.applyWalkShift);
  const commute = computeCommuteComparison(inputs, selection.selectedCommuteMode);

  const outdoorElevated =
    exposure.cautionPrimaryIndoor ||
    (exposure.baselineMaxUsAqi !== null && exposure.baselineMaxUsAqi >= US_AQI_GENERAL_CAUTION) ||
    snapshot.mode === "unavailable";

  const { actions: indoorActions, primary: primaryIndoorAction } = selectIndoorActions(
    inputs,
    outdoorElevated,
  );
  const { baseline: baselineTimeline, proposed: proposedTimeline } = buildTimelines(
    inputs,
    dayOffset,
    exposure,
    commute,
  );
  const factBundle = buildFactBundle(
    snapshot,
    inputs,
    dayOffset,
    exposure,
    commute,
    primaryIndoorAction,
    indoorActions,
  );
  const communityNote = buildCommunityNote(
    snapshot,
    inputs,
    dayOffset,
    exposure,
    commute,
    primaryIndoorAction,
  );

  const { hourly, ...snapshotMeta } = snapshot;

  return {
    snapshot: { ...snapshotMeta, hourlyCount: hourly.length },
    hourly,
    inputs,
    selection: {
      applyWalkShift: exposure.applied,
      selectedCommuteMode: commute.selectedMode,
      selectedIndoorActionId: selection.selectedIndoorActionId ?? primaryIndoorAction.id,
    },
    baselineTimeline,
    proposedTimeline,
    exposure,
    commute,
    indoorActions,
    primaryIndoorAction,
    factBundle,
    communityNote,
  };
}
