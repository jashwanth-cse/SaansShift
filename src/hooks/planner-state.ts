/** Pure planner draft storage, active snapshot resolution, and derived UI presentation helpers. */
import { CITY_LIST } from "@/data/cities";
import { getDelhiFixtureSnapshot } from "@/data/fixtures";
import { MINUTE_MS } from "@/domain/constants";
import {
  formatMinAs12h,
  formatMinRange12h,
  getIstDayStartMs,
  intervalsOverlap,
  istMinutesToUtcMs,
} from "@/domain/time";
import type {
  CityId,
  ComputedPlan,
  DraftSelection,
  FixtureVariant,
  ForecastSnapshot,
  HouseholdInputs,
} from "@/domain/types";
import { PersistedDraftSchema } from "@/hooks/planner-contracts";

/** Local storage persistence key and schema version for household planner drafts. */
export const STORAGE_KEY = "saansshift.draft.v1";
/** Version number embedded in stored draft payloads. */
export const DRAFT_SCHEMA_VERSION = 1;

/** Serializable draft payload stored in browser localStorage. */
export interface PersistedDraft {
  version: number;
  mode: "fixture" | "live";
  fixtureVariant: FixtureVariant;
  cityId: CityId;
  dayOffset: 0 | 1;
  inputs: HouseholdInputs;
  selection: DraftSelection;
}

/** Browser `beforeinstallprompt` event interface for progressive web app installation. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** Initial baseline planner selection before any shift or commute switch is applied. */
export const DEFAULT_SELECTION: DraftSelection = {
  applyWalkShift: false,
  selectedCommuteMode: "car",
  selectedIndoorActionId: null,
};

/** Default to Tomorrow (IST) in live mode once today's flexible walk window has ended. */
export function defaultDayOffsetForLiveNow(nowMs: number, walkWindowEndMin: number): 0 | 1 {
  const istDayStart = getIstDayStartMs(nowMs);
  return nowMs >= istDayStart + walkWindowEndMin * MINUTE_MS ? 1 : 0;
}

/** Construct an explicit client-side unavailable forecast snapshot without fabricating readings. */
export function buildUnavailableClientSnapshot(cityId: CityId, reason: string): ForecastSnapshot {
  return {
    mode: "unavailable",
    cityId,
    cityLabel: CITY_LIST.find((c) => c.id === cityId)?.label ?? cityId,
    provider: "Open-Meteo (CAMS Global)",
    resolution: "CAMS ENSEMBLE (~45 km global model grid)",
    fetchedAtMs: null,
    validFromMs: null,
    validToMs: null,
    referenceNowMs: Date.now(),
    version: `unavailable-${cityId}-${Date.now()}`,
    reason,
    hourly: [],
  };
}

/** Resolve the authoritative active snapshot for fixture or live mode. */
export function resolveActiveSnapshot(
  mode: "fixture" | "live",
  fixtureVariant: FixtureVariant,
  liveSnapshot: ForecastSnapshot | null,
  cityId: CityId,
  isLoadingForecast: boolean,
): ForecastSnapshot {
  if (mode === "fixture") return getDelhiFixtureSnapshot(fixtureVariant);
  if (liveSnapshot && liveSnapshot.cityId === cityId) return liveSnapshot;
  return buildUnavailableClientSnapshot(
    cityId,
    isLoadingForecast ? "Loading live forecast…" : "Live forecast not loaded yet.",
  );
}

/** Read and validate any persisted draft from `localStorage`, returning `null` if invalid. */
export function loadPersistedDraft(): PersistedDraft | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const result = PersistedDraftSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    // Corrupted JSON or disabled storage falls back cleanly to default fixture mode.
    return null;
  }
}

/** Persist the active household draft without throwing in restricted storage environments. */
export function savePersistedDraft(payload: PersistedDraft): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Restricted or full storage must not block interactive planning.
  }
}

/** Remove any stored draft when resetting the planner. */
export function clearPersistedDraft(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Restricted storage mode cannot throw on reset.
  }
}

/** Derive formatted schedule labels, overlap guarantees, and preview flags from the active plan. */
export function computeDerivedPlanView(
  plan: ComputedPlan,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  isPreviewingWalk: boolean,
  isPreviewingCommute: boolean,
) {
  const { exposure, commute, snapshot } = plan;
  const hasEligibleWalkShift =
    exposure.status === "comparable" &&
    exposure.candidate !== null &&
    exposure.candidate.eligibleToApply;
  const effectivePreviewingWalk = isPreviewingWalk && hasEligibleWalkShift && !exposure.applied;

  const walkStartMin =
    (effectivePreviewingWalk || exposure.applied) && exposure.candidate
      ? exposure.candidate.startMin
      : exposure.baselineStartMin;
  const walkStartMs = istMinutesToUtcMs(snapshot.referenceNowMs, dayOffset, walkStartMin);
  const pickupStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    inputs.pickupStartMin,
  );
  const pickupSupportedByPlan = !intervalsOverlap(
    walkStartMs,
    walkStartMs + inputs.walkDurationMin * MINUTE_MS,
    pickupStartMs,
    pickupStartMs + inputs.pickupDurationMin * MINUTE_MS,
  );

  const suggestedCommuteOption =
    commute.recommendedEstimate && commute.recommendedEstimate.mode !== "car"
      ? commute.recommendedEstimate
      : null;

  return {
    hasEligibleWalkShift,
    effectivePreviewingWalk,
    effectivePreviewingCommute:
      isPreviewingCommute && !commute.applied && suggestedCommuteOption !== null,
    suggestedCommuteOption,
    busOption: commute.options.find((o) => o.mode === "bus"),
    walkOption: commute.options.find((o) => o.mode === "walk"),
    metroOption: commute.options.find((o) => o.mode === "metro"),
    pickupSupportedByPlan,
    baselineWalkRange: formatMinRange12h(
      exposure.baselineStartMin,
      inputs.walkDurationMin,
      dayOffset,
    ),
    candidateWalkRange: exposure.candidate
      ? formatMinRange12h(exposure.candidate.startMin, inputs.walkDurationMin, dayOffset)
      : null,
    pickupRange: formatMinRange12h(inputs.pickupStartMin, inputs.pickupDurationMin, dayOffset),
    pickupStart12h: formatMinAs12h(inputs.pickupStartMin),
  };
}
