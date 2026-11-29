/** Shared contracts for pure planning, API validation, and accessible presentation. */
/** Curated city identifiers accepted by both the browser and API. */
export type CityId = "delhi" | "noida" | "gurugram" | "lucknow" | "chennai";

/** Public city-center coordinates and display metadata. */
export interface CityMeta {
  id: CityId;
  label: string;
  region: string;
  latitude: number;
  longitude: number;
}

/** Actual forecast provenance and freshness, independent of generation mode. */
export type DataMode = "fixture" | "fresh" | "stale" | "unavailable";

/** Versioned synthetic scenarios for demonstrations and deterministic checks. */
export type FixtureVariant = "oracle" | "high_aqi" | "missing_hour";

/** Whether a validated model response or deterministic rules produced the brief. */
export type GenerationMode = "gemini" | "rules";

/** The user-selected conservative AQI policy. */
export type HouseholdPreference = "general" | "extra_caution";

/** Transport alternatives supported by the comparison interface. */
export type CommuteMode = "car" | "bus" | "walk" | "metro";

/** Public reference and the precise scope of claims it supports. */
export interface SourceRef {
  id: string;
  title: string;
  organization: string;
  url: string;
  scopeNote: string;
}

/** One modeled hour; missing measurements remain null. */
export interface HourlyPoint {
  /** UTC epoch milliseconds for the start of the 1-hour interval [timeMs, timeMs + 3600_000). */
  timeMs: number;
  /** Modeled PM2.5 in ug/m3, or null when missing/invalid. */
  pm25: number | null;
  /** Modeled US AQI (provider value), or null when missing/invalid. */
  usAqi: number | null;
}

/** A timestamped, city-scoped forecast with explicit provenance. */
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

/** A baseline or proposed routine event on the scenario day. */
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

/** Bounded household choices; no names, addresses, or medical details. */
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

/** Independent requested changes, resolved against current eligibility. */
export interface DraftSelection {
  applyWalkShift: boolean;
  selectedCommuteMode: CommuteMode;
  selectedIndoorActionId: ActionId | null;
}

/** A fully covered walk interval with improvement and caution decisions. */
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

/** Baseline, candidate, and applied concentration-time proxy values. */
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

/** Direct operating CO2 estimate or an explicitly qualitative alternative. */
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

/** Independent per-traveler round-trip emissions comparison. */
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

/** Allowlisted actions that may appear in a grounded brief. */
export type ActionId =
  | "shift_walk"
  | "indoor_postpone_walk"
  | "switch_commute_bus"
  | "switch_commute_walk"
  | "use_vented_exhaust"
  | "reduce_indoor_combustion"
  | "consider_hepa_cleaner";

/** Server-computed evidence identifiers available to the explanation contract. */
export type EvidenceId =
  | "ev_walk_proxy"
  | "ev_walk_caution"
  | "ev_pickup_fixed"
  | "ev_commute_co2"
  | "ev_indoor_exhaust"
  | "ev_indoor_source"
  | "ev_indoor_cleaner"
  | "ev_forecast_mode";

/** Allowlisted explanation categories, further scoped by action. */
export type ReasonKind =
  | "exposure_reduction"
  | "fixed_constraint"
  | "caution_threshold"
  | "commute_emissions"
  | "vented_exhaust"
  | "source_reduction"
  | "filtration_support"
  | "data_provenance";

/** Reviewed source-control guidance with applicability, caveat, and citations. */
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

/** An eligible action and the evidence/reason scopes permitted for it. */
export interface FactActionEntry {
  actionId: ActionId;
  title: string;
  chosen: boolean;
  allowedReasonKinds: ReasonKind[];
  allowedEvidenceIds: EvidenceId[];
  summaryFact: string;
}

/** Bounded authoritative facts used by both model and fallback explanations. */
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

/** Constrained response structure; all identifiers require semantic validation. */
export interface GeneratedBrief {
  actionOrder: ActionId[];
  reasons: Array<{
    actionId: ActionId;
    evidenceIds: EvidenceId[];
    reasonKind: ReasonKind;
    explanation: string;
  }>;
}

/** Validated brief with the actual generation mode and fallback metadata. */
export interface ResolvedBrief {
  generationMode: GenerationMode;
  fallbackReason?: string;
  modelId?: string;
  brief: GeneratedBrief;
}

/** Complete deterministic view model derived from a forecast and household draft. */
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
