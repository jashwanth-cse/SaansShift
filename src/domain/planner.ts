/** Pure household-plan orchestration and immutable baseline/proposed timelines. */
import { selectIndoorActions } from "@/data/indoorCatalog";
import { computeCommuteComparison } from "@/domain/commute";
import { US_AQI_GENERAL_CAUTION } from "@/domain/constants";
import { buildExposureComparison } from "@/domain/exposure";
import { buildFactBundle } from "@/domain/evidence";
import { buildCommunityNote } from "@/domain/community";
import { formatMinRangeAsIst } from "@/domain/time";
import type {
  CommuteComparison,
  ComputedPlan,
  DraftSelection,
  ExposureComparison,
  ForecastSnapshot,
  HouseholdInputs,
  ScheduleEvent,
} from "@/domain/types";

// Preserve the public domain entrypoint while keeping independent responsibilities isolated.
export { formatRounded, formatProxyIntOrDec } from "@/domain/format";
export { buildFactBundle } from "@/domain/evidence";
export { buildRulesBrief } from "@/domain/brief";
export { buildCommunityNote } from "@/domain/community";

function createFixedPickupEvent(inputs: HouseholdInputs): ScheduleEvent {
  return {
    id: "pickup",
    title: "School pickup",
    kind: "fixed",
    fixed: true,
    startMin: inputs.pickupStartMin,
    durationMin: inputs.pickupDurationMin,
    note: "Locked fixed commitment — never moved",
  };
}

function buildBaselineEvents(
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  commuteStart: number,
  baselineCarLabel: string,
): ScheduleEvent[] {
  return [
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
      title: `Commute (${baselineCarLabel})`,
      kind: "commute",
      fixed: false,
      startMin: commuteStart,
      durationMin: 45,
      note: `${inputs.oneWayKm} km each way (${inputs.carPassengers} ${
        inputs.carPassengers === 1 ? "occupant" : "occupants"
      })`,
    },
    createFixedPickupEvent(inputs),
  ];
}

function buildProposedEvents(
  inputs: HouseholdInputs,
  commuteStart: number,
  baselineCarLabel: string,
  exposure: ExposureComparison,
  commute: CommuteComparison,
): ScheduleEvent[] {
  return [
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
        : `Commute (${baselineCarLabel})`,
      kind: "commute",
      fixed: false,
      startMin: commuteStart,
      durationMin: 45,
      note: commute.applied ? "Switched from petrol hatchback" : "Unchanged from baseline",
    },
    createFixedPickupEvent(inputs),
  ];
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
  const baselineCarLabel = commute.options[0]!.label;
  const baseline = buildBaselineEvents(inputs, dayOffset, commuteStart, baselineCarLabel);
  const proposed = buildProposedEvents(inputs, commuteStart, baselineCarLabel, exposure, commute);

  baseline.sort((a, b) => a.startMin - b.startMin);
  proposed.sort((a, b) => a.startMin - b.startMin);
  return { baseline, proposed };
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
