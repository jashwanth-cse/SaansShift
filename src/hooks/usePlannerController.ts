"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CITY_LIST } from "@/data/cities";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { MINUTE_MS } from "@/domain/constants";
import { computeHouseholdPlan } from "@/domain/planner";
import {
  formatMinAs12h,
  formatMinRange12h,
  getIstDayStartMs,
  intervalsOverlap,
  istMinutesToUtcMs,
} from "@/domain/time";
import type {
  CityId,
  CommuteMode,
  DraftSelection,
  FixtureVariant,
  ForecastSnapshot,
  HouseholdInputs,
  ResolvedBrief,
} from "@/domain/types";
import type { MobileTab } from "@/components/planner/MobileBottomNav";
import {
  BriefResponseSchema,
  ForecastSnapshotSchema,
  PersistedDraftSchema,
} from "@/hooks/planner-contracts";

const STORAGE_KEY = "saansshift.draft.v1";
const DRAFT_SCHEMA_VERSION = 1;

interface PersistedDraft {
  version: number;
  mode: "fixture" | "live";
  fixtureVariant: FixtureVariant;
  cityId: CityId;
  dayOffset: 0 | 1;
  inputs: HouseholdInputs;
  selection: DraftSelection;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DEFAULT_SELECTION: DraftSelection = {
  applyWalkShift: false,
  selectedCommuteMode: "car",
  selectedIndoorActionId: null,
};

function defaultDayOffsetForLiveNow(nowMs: number, walkWindowEndMin: number): 0 | 1 {
  const istDayStart = getIstDayStartMs(nowMs);
  return nowMs >= istDayStart + walkWindowEndMin * MINUTE_MS ? 1 : 0;
}

function buildUnavailableClientSnapshot(cityId: CityId, reason: string): ForecastSnapshot {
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

/**
 * Manages planner household state, localStorage draft recovery, live Open-Meteo fetching
 * with stale-response tokens, grounded Gemini brief requests, and PWA installability.
 */
export function usePlannerController() {
  const [mode, setMode] = useState<"fixture" | "live">("fixture");
  const [fixtureVariant, setFixtureVariant] = useState<FixtureVariant>("oracle");
  const [cityId, setCityId] = useState<CityId>("delhi");
  const [dayOffset, setDayOffset] = useState<0 | 1>(0);
  const [inputs, setInputs] = useState<HouseholdInputs>(DEFAULT_HOUSEHOLD_INPUTS);
  const [selection, setSelection] = useState<DraftSelection>(DEFAULT_SELECTION);
  const [draftRevision, setDraftRevision] = useState<number>(1);

  const [isPreviewingWalk, setIsPreviewingWalk] = useState<boolean>(false);
  const [isPreviewingCommute, setIsPreviewingCommute] = useState<boolean>(false);
  const [liveSnapshot, setLiveSnapshot] = useState<ForecastSnapshot | null>(null);
  const [isLoadingForecast, setIsLoadingForecast] = useState<boolean>(false);

  const [briefResult, setBriefResult] = useState<ResolvedBrief | null>(null);
  const [isLoadingBrief, setIsLoadingBrief] = useState<boolean>(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [whyOpen, setWhyOpen] = useState<boolean>(false);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "fallback">("idle");
  const [mobileTab, setMobileTab] = useState<MobileTab>("dispatch");
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  const airRequestTokenRef = useRef(0);
  const briefRequestTokenRef = useRef(0);
  const draftRevisionRef = useRef(1);
  const hydratedRef = useRef(false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallPrompt(null);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const result = PersistedDraftSchema.safeParse(JSON.parse(raw));
          if (result.success) {
            const parsed = result.data;
            setFixtureVariant(parsed.fixtureVariant);
            setCityId(parsed.cityId);
            setDayOffset(parsed.dayOffset);
            setInputs(parsed.inputs);
            setSelection(parsed.selection);
            if (parsed.mode === "live") {
              setMode("live");
              void loadLiveForecast(parsed.cityId, parsed.dayOffset);
            }
          }
        }
      } catch {
        // Ignore malformed localStorage drafts so cold launch always succeeds
      } finally {
        hydratedRef.current = true;
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      const payload: PersistedDraft = {
        version: DRAFT_SCHEMA_VERSION,
        mode,
        fixtureVariant,
        cityId,
        dayOffset,
        inputs,
        selection,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors in restricted browsing modes
    }
  }, [mode, fixtureVariant, cityId, dayOffset, inputs, selection]);

  const activeSnapshot: ForecastSnapshot = useMemo(() => {
    if (mode === "fixture") return getDelhiFixtureSnapshot(fixtureVariant);
    if (liveSnapshot && liveSnapshot.cityId === cityId) return liveSnapshot;
    return buildUnavailableClientSnapshot(
      cityId,
      isLoadingForecast ? "Loading live forecast…" : "Live forecast not loaded yet.",
    );
  }, [mode, fixtureVariant, liveSnapshot, cityId, isLoadingForecast]);

  const plan = useMemo(
    () => computeHouseholdPlan(activeSnapshot, inputs, selection, dayOffset),
    [activeSnapshot, inputs, selection, dayOffset],
  );

  function bumpDraftRevision() {
    draftRevisionRef.current += 1;
    setDraftRevision((prev) => prev + 1);
    briefRequestTokenRef.current += 1;
    setIsLoadingBrief(false);
    setBriefResult(null);
    setPlanNotice(null);
    setBriefError(null);
    setCopyStatus("idle");
  }

  async function loadLiveForecast(targetCity: CityId, explicitDayOffset?: 0 | 1) {
    const reqToken = ++airRequestTokenRef.current;
    const sentRevision = draftRevisionRef.current;
    briefRequestTokenRef.current += 1;
    setIsLoadingBrief(false);
    setBriefResult(null);
    setIsLoadingForecast(true);
    setPlanNotice(null);

    try {
      const response = await fetch(`/api/air?city=${encodeURIComponent(targetCity)}`, {
        cache: "no-store",
      });
      const parsed = ForecastSnapshotSchema.safeParse(await response.json());
      if (reqToken !== airRequestTokenRef.current) return;
      briefRequestTokenRef.current += 1;
      setIsLoadingBrief(false);
      setBriefResult(null);

      if (parsed.success && parsed.data.cityId === targetCity) {
        const data = parsed.data;
        setLiveSnapshot(data);
        if (explicitDayOffset === undefined && sentRevision === draftRevisionRef.current) {
          setDayOffset(defaultDayOffsetForLiveNow(data.referenceNowMs, inputs.walkWindowEndMin));
        }
      } else {
        setLiveSnapshot(
          buildUnavailableClientSnapshot(targetCity, "Live forecast response was invalid."),
        );
      }
    } catch {
      if (reqToken === airRequestTokenRef.current) {
        briefRequestTokenRef.current += 1;
        setIsLoadingBrief(false);
        setBriefResult(null);
        setLiveSnapshot(
          buildUnavailableClientSnapshot(targetCity, "Network error while fetching live forecast."),
        );
      }
    } finally {
      if (reqToken === airRequestTokenRef.current) {
        setIsLoadingForecast(false);
      }
    }
  }

  async function handleExplainMyPlan() {
    const reqToken = ++briefRequestTokenRef.current;
    const sentMode = mode;
    setIsLoadingBrief(true);
    setBriefError(null);
    setPlanNotice(null);

    try {
      const response = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          fixtureVariant,
          dayOffset,
          draftRevision,
          forecastVersion: activeSnapshot.version,
          inputs,
          selection,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const rawData: unknown = await response.json();
      if (reqToken !== briefRequestTokenRef.current) return;
      const data = BriefResponseSchema.parse(rawData);
      if (data.draftRevision !== draftRevision || data.plan.snapshot.cityId !== cityId) {
        throw new Error("Explanation does not match the active draft");
      }

      if (sentMode === "live") {
        const refreshed: ForecastSnapshot = {
          ...data.plan.snapshot,
          hourly: data.plan.hourly,
        };
        setLiveSnapshot(refreshed);
      }
      if (data.planChangedFromDraft) {
        setPlanNotice(data.planChangeNotice ?? "Forecast updated and adjusted eligible actions.");
        if (data.plan?.selection) {
          setSelection(data.plan.selection);
          setIsPreviewingWalk(false);
        }
      }
      setBriefResult(data.briefResult);
    } catch {
      if (reqToken === briefRequestTokenRef.current) {
        setBriefError("Could not generate an explanation right now. Please retry.");
      }
    } finally {
      if (reqToken === briefRequestTokenRef.current) {
        setIsLoadingBrief(false);
      }
    }
  }

  function handleSelectDemo(variant: FixtureVariant = "oracle") {
    airRequestTokenRef.current += 1;
    setIsLoadingForecast(false);
    setMode("fixture");
    setFixtureVariant(variant);
    setCityId("delhi");
    setDayOffset(0);
    setInputs((prev) => ({ ...prev, cityId: "delhi" }));
    setIsPreviewingWalk(false);
    bumpDraftRevision();
  }

  function handleSelectLive(nextCity: CityId = cityId) {
    setMode("live");
    setCityId(nextCity);
    setInputs((prev) => ({ ...prev, cityId: nextCity }));
    setIsPreviewingWalk(false);
    bumpDraftRevision();
    void loadLiveForecast(nextCity);
  }

  function handleResetPlan() {
    airRequestTokenRef.current += 1;
    setIsLoadingForecast(false);
    setMode("fixture");
    setFixtureVariant("oracle");
    setCityId("delhi");
    setDayOffset(0);
    setInputs(DEFAULT_HOUSEHOLD_INPUTS);
    setSelection(DEFAULT_SELECTION);
    setIsPreviewingWalk(false);
    setIsPreviewingCommute(false);
    bumpDraftRevision();
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function handleUpdateInputs(updater: (prev: HouseholdInputs) => HouseholdInputs) {
    bumpDraftRevision();
    setInputs(updater);
  }

  function handleToggleAvailableMode(targetMode: Exclude<CommuteMode, "car">) {
    bumpDraftRevision();
    setIsPreviewingCommute(false);
    setInputs((prev) => {
      const exists = prev.availableModes.includes(targetMode);
      const nextModes = exists
        ? prev.availableModes.filter((m) => m !== targetMode)
        : [...prev.availableModes, targetMode];
      return { ...prev, availableModes: nextModes.length > 0 ? nextModes : ["car"] };
    });
    if (selection.selectedCommuteMode === targetMode) {
      setSelection((prev) => ({ ...prev, selectedCommuteMode: "car" }));
    }
  }

  async function handleCopyCommunityNote() {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(plan.communityNote);
        setCopyStatus("copied");
        return;
      }
    } catch {
      // Fall back to selectable textarea below when clipboard permission is denied
    }
    setCopyStatus("fallback");
  }

  function handleSelectMobileTab(tab: MobileTab) {
    setMobileTab(tab);
    if (typeof window !== "undefined") window.scrollTo(0, 0);
  }

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallPrompt(null);
  }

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
    mode,
    fixtureVariant,
    cityId,
    dayOffset,
    inputs,
    plan,
    isLoadingForecast,
    briefResult,
    isLoadingBrief,
    planNotice,
    briefError,
    whyOpen,
    copyStatus,
    mobileTab,
    installPrompt,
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
    setWhyOpen,
    loadLiveForecast,
    handleSelectDemo,
    handleSelectLive,
    handleResetPlan,
    handleExplainMyPlan,
    handleCopyCommunityNote,
    handleUpdateInputs,
    handleToggleAvailableMode,
    handleSelectMobileTab,
    handleInstallApp,
    previewWalk: () => setIsPreviewingWalk(true),
    dismissWalkPreview: () => setIsPreviewingWalk(false),
    applyWalk: () => {
      bumpDraftRevision();
      setIsPreviewingWalk(false);
      setSelection((prev) => ({ ...prev, applyWalkShift: true }));
    },
    undoWalk: () => {
      bumpDraftRevision();
      setIsPreviewingWalk(false);
      setSelection((prev) => ({ ...prev, applyWalkShift: false }));
    },
    previewCommute: () => setIsPreviewingCommute(true),
    dismissCommutePreview: () => setIsPreviewingCommute(false),
    applyCommute: (targetMode: CommuteMode) => {
      bumpDraftRevision();
      setIsPreviewingCommute(false);
      setSelection((prev) => ({ ...prev, selectedCommuteMode: targetMode }));
    },
    undoCommute: () => {
      bumpDraftRevision();
      setIsPreviewingCommute(false);
      setSelection((prev) => ({ ...prev, selectedCommuteMode: "car" }));
    },
    changeDayOffset: (nextDay: 0 | 1) => {
      bumpDraftRevision();
      setDayOffset(nextDay);
    },
  };
}
