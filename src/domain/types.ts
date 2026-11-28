export type CityId = "delhi" | "noida" | "gurugram" | "lucknow" | "chennai";

export interface CityMeta {
  id: CityId;
  label: string;
  region: string;
  latitude: number;
  longitude: number;
}

export type DataMode = "fixture" | "fresh" | "stale" | "unavailable";

export type FixtureVariant = "oracle" | "high_aqi" | "missing_hour";

export type GenerationMode = "gemini" | "rules";

export type HouseholdPreference = "general" | "extra_caution";

export type CommuteMode = "car" | "bus" | "walk" | "metro";

export interface SourceRef {
  id: string;
  title: string;
  organization: string;
  url: string;
  scopeNote: string;
}

export interface HourlyPoint {
  /** UTC epoch milliseconds for the start of the 1-hour interval [timeMs, timeMs + 3600_000). */
  timeMs: number;
  /** Modeled PM2.5 in ug/m3, or null when missing/invalid. */
  pm25: number | null;
  /** Modeled US AQI (provider value), or null when missing/invalid. */
  usAqi: number | null;
}

export interface ForecastSnapshot {
  mode: DataMode;
  cityId: CityId;
  cityLabel: string;
  provider: string;
  resolution: string;
  fetchedAtMs: number | null;
  validFromMs: number | null;
  validToMs: number | null;
  /** Scenario clock in UTC ms (frozen for fixture, server clock for live). */
  referenceNowMs: number;
  version: string;
  fixtureVariant?: FixtureVariant;
  reason?: string;
  hourly: HourlyPoint[];
}

export interface ScheduleEvent {
  id: string;
  title: string;
  kind: "fixed" | "flexible" | "commute";
  fixed: boolean;
  /** Minutes from 00:00 IST on the scenario day (may exceed 1440 for next-day slots). */
  startMin: number;
  durationMin: number;
  note?: string;
}

export interface HouseholdInputs {
  cityId: CityId;
  preference: HouseholdPreference;
  walkStartMin: number;
  walkDurationMin: number;
  walkWindowStartMin: number;
  walkWindowEndMin: number;
  pickupStartMin: number;
  pickupDurationMin: number;
  oneWayKm: number;
  busOneWayKm: number | null;
  carPassengers: number;
  availableModes: CommuteMode[];
  hasVentedExhaust: boolean;
  hasAirCleaner: boolean;
  usesIncenseOrSmoke: boolean;
}

export interface DraftSelection {
  applyWalkShift: boolean;
  selectedCommuteMode: CommuteMode;
  selectedIndoorActionId: ActionId | null;
}

export interface WalkCandidate {
  startMin: number;
  endMin: number;
  startMs: number;
  endMs: number;
  proxyUgHm3: number;
  twaUgM3: number;
  maxUsAqi: number | null;
  hasMissingAqi: boolean;
  cautionState: "ok" | "elevated_extra_caution" | "elevated_all" | "unknown_aqi";
  eligibleToApply: boolean;
  meetsImprovementFilter: boolean;
  absShiftMin: number;
}

export interface ExposureComparison {
  status: "comparable" | "no_candidate" | "unknown_baseline" | "unknown_forecast";
  reason: string;
  baselineStartMin: number;
  baselineEndMin: number;
  baselineProxy: number | null;
  baselineTwa: number | null;
  baselineMaxUsAqi: number | null;
  candidate: WalkCandidate | null;
  allCandidatesCount: number;
  cautionPrimaryIndoor: boolean;
  deltaProxy: number | null;
  percentLower: number | null;
  applied: boolean;
  effectiveStartMin: number;
  effectiveEndMin: number;
  effectiveProxy: number | null;
}

export interface CommuteModeEstimate {
  mode: CommuteMode;
  label: string;
  available: boolean;
  quantified: boolean;
  roundTripKgCo2: number | null;
  oneWayKmUsed: number;
  assumedSameDistance: boolean;
  qualitativeNote: string;
}

export interface CommuteComparison {
  baselineMode: "car";
  baselineKgCo2: number;
  selectedMode: CommuteMode;
  selectedEstimate: CommuteModeEstimate;
  recommendedMode: CommuteMode | null;
  recommendedEstimate: CommuteModeEstimate | null;
  deltaKgCo2: number | null;
  percentChange: number | null;
  options: CommuteModeEstimate[];
  applied: boolean;
}

export type ActionId =
  | "shift_walk"
  | "indoor_postpone_walk"
  | "switch_commute_bus"
  | "switch_commute_walk"
  | "use_vented_exhaust"
  | "reduce_indoor_combustion"
  | "consider_hepa_cleaner";

export type EvidenceId =
  | "ev_walk_proxy"
  | "ev_walk_caution"
  | "ev_pickup_fixed"
  | "ev_commute_co2"
  | "ev_indoor_exhaust"
  | "ev_indoor_source"
  | "ev_indoor_cleaner"
  | "ev_forecast_mode";

export type ReasonKind =
  | "exposure_reduction"
  | "fixed_constraint"
  | "caution_threshold"
  | "commute_emissions"
  | "vented_exhaust"
  | "source_reduction"
  | "filtration_support"
  | "data_provenance";

export interface IndoorAction {
  id: Extract<
    ActionId,
    "use_vented_exhaust" | "reduce_indoor_combustion" | "consider_hepa_cleaner"
  >;
  title: string;
  reason: string;
  caveat: string;
  impactDirection: string;
  sourceIds: string[];
  recommended: boolean;
}

export interface FactActionEntry {
  actionId: ActionId;
  title: string;
  chosen: boolean;
  allowedReasonKinds: ReasonKind[];
  allowedEvidenceIds: EvidenceId[];
  summaryFact: string;
}

export interface FactBundle {
  cityLabel: string;
  dataMode: DataMode;
  preference: HouseholdPreference;
  fixedEvents: string[];
  metricIds: string[];
  sourceIds: string[];
  actions: FactActionEntry[];
  factsById: Record<EvidenceId, string>;
}

export interface GeneratedBrief {
  actionOrder: ActionId[];
  reasons: Array<{
    actionId: ActionId;
    evidenceIds: EvidenceId[];
    reasonKind: ReasonKind;
    explanation: string;
  }>;
}

export interface ResolvedBrief {
  generationMode: GenerationMode;
  fallbackReason?: string;
  modelId?: string;
  brief: GeneratedBrief;
}

export interface ComputedPlan {
  snapshot: Omit<ForecastSnapshot, "hourly"> & { hourlyCount: number };
  hourly: HourlyPoint[];
  inputs: HouseholdInputs;
  selection: DraftSelection;
  baselineTimeline: ScheduleEvent[];
  proposedTimeline: ScheduleEvent[];
  exposure: ExposureComparison;
  commute: CommuteComparison;
  indoorActions: IndoorAction[];
  primaryIndoorAction: IndoorAction;
  factBundle: FactBundle;
  communityNote: string;
}
