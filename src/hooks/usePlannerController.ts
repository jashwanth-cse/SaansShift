"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_HOUSEHOLD_INPUTS } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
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
import { BriefResponseSchema, ForecastSnapshotSchema } from "@/hooks/planner-contracts";
import {
  type BeforeInstallPromptEvent,
  DEFAULT_SELECTION,
  DRAFT_SCHEMA_VERSION,
  buildUnavailableClientSnapshot,
  clearPersistedDraft,
  computeDerivedPlanView,
  defaultDayOffsetForLiveNow,
  loadPersistedDraft,
  resolveActiveSnapshot,
  savePersistedDraft,
} from "@/hooks/planner-state";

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

  const [isPreviewingWalk, setIsPreviewingWalk] = useState(false);
  const [isPreviewingCommute, setIsPreviewingCommute] = useState(false);
  const [liveSnapshot, setLiveSnapshot] = useState<ForecastSnapshot | null>(null);
  const [isLoadingForecast, setIsLoadingForecast] = useState(false);

  const [briefResult, setBriefResult] = useState<ResolvedBrief | null>(null);
  const [isLoadingBrief, setIsLoadingBrief] = useState(false);
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [briefError, setBriefError] = useState<string | null>(null);

  const [whyOpen, setWhyOpen] = useState(false);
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
      const saved = loadPersistedDraft();
      if (saved) {
        setFixtureVariant(saved.fixtureVariant);
        setCityId(saved.cityId);
        setDayOffset(saved.dayOffset);
        setInputs(saved.inputs);
        setSelection(saved.selection);
        if (saved.mode === "live") {
          setMode("live");
          void loadLiveForecast(saved.cityId, saved.dayOffset);
        }
      }
      hydratedRef.current = true;
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    savePersistedDraft({
      version: DRAFT_SCHEMA_VERSION,
      mode,
      fixtureVariant,
      cityId,
      dayOffset,
      inputs,
      selection,
    });
  }, [mode, fixtureVariant, cityId, dayOffset, inputs, selection]);

  const activeSnapshot = useMemo(
    () => resolveActiveSnapshot(mode, fixtureVariant, liveSnapshot, cityId, isLoadingForecast),
    [mode, fixtureVariant, liveSnapshot, cityId, isLoadingForecast],
  );
  const plan = useMemo(
    () => computeHouseholdPlan(activeSnapshot, inputs, selection, dayOffset),
    [activeSnapshot, inputs, selection, dayOffset],
  );
  const derived = computeDerivedPlanView(
    plan,
    inputs,
    dayOffset,
    isPreviewingWalk,
    isPreviewingCommute,
  );

  function invalidateBriefState() {
    briefRequestTokenRef.current += 1;
    setIsLoadingBrief(false);
    setBriefResult(null);
  }

  function bumpDraftRevision() {
    draftRevisionRef.current += 1;
    invalidateBriefState();
    setPlanNotice(null);
    setBriefError(null);
    setCopyStatus("idle");
  }

  async function loadLiveForecast(targetCity: CityId, explicitDayOffset?: 0 | 1) {
    const reqToken = ++airRequestTokenRef.current;
    const sentRevision = draftRevisionRef.current;
    invalidateBriefState();
    setIsLoadingForecast(true);
    setPlanNotice(null);

    try {
      const response = await fetch(`/api/air?city=${encodeURIComponent(targetCity)}`, {
        cache: "no-store",
      });
      const parsed = ForecastSnapshotSchema.safeParse(await response.json());
      if (reqToken !== airRequestTokenRef.current) return;
      invalidateBriefState();

      if (parsed.success && parsed.data.cityId === targetCity) {
        setLiveSnapshot(parsed.data);
        if (explicitDayOffset === undefined && sentRevision === draftRevisionRef.current) {
          setDayOffset(
            defaultDayOffsetForLiveNow(parsed.data.referenceNowMs, inputs.walkWindowEndMin),
          );
        }
      } else {
        setLiveSnapshot(
          buildUnavailableClientSnapshot(targetCity, "Live forecast response was invalid."),
        );
      }
    } catch {
      if (reqToken === airRequestTokenRef.current) {
        invalidateBriefState();
        setLiveSnapshot(
          buildUnavailableClientSnapshot(targetCity, "Network error while fetching live forecast."),
        );
      }
    } finally {
      if (reqToken === airRequestTokenRef.current) setIsLoadingForecast(false);
    }
  }

  async function handleExplainMyPlan() {
    const reqToken = ++briefRequestTokenRef.current;
    const sentMode = mode;
    const sentRevision = draftRevisionRef.current;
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
          draftRevision: sentRevision,
          forecastVersion: activeSnapshot.version,
          inputs,
          selection,
        }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const rawData: unknown = await response.json();
      if (reqToken !== briefRequestTokenRef.current) return;
      const data = BriefResponseSchema.parse(rawData);
      if (data.draftRevision !== draftRevisionRef.current || data.plan.snapshot.cityId !== cityId) {
        throw new Error("Explanation does not match the active draft");
      }

      if (sentMode === "live") {
        setLiveSnapshot({ ...data.plan.snapshot, hourly: data.plan.hourly });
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
      if (reqToken === briefRequestTokenRef.current) setIsLoadingBrief(false);
    }
  }

  function handleSelectDemo(variant: FixtureVariant = "oracle") {
    airRequestTokenRef.current += 1;
    setIsLoadingForecast(false);
    setMode("fixture");
    setFixtureVariant(variant);
    setCityId("delhi");
    setDayOffset(0);
    setIsPreviewingWalk(false);
    bumpDraftRevision();
  }

  function handleSelectLive(targetCity: CityId = cityId) {
    setMode("live");
    setCityId(targetCity);
    setIsPreviewingWalk(false);
    setInputs((prev) => ({ ...prev, cityId: targetCity }));
    bumpDraftRevision();
    void loadLiveForecast(targetCity);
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
    clearPersistedDraft();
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
      // Clipboard permissions may be blocked; display selectable textarea fallback below.
    }
    setCopyStatus("fallback");
  }

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") setInstallPrompt(null);
  }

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
    ...derived,
    setWhyOpen,
    loadLiveForecast,
    handleSelectDemo,
    handleSelectLive,
    handleResetPlan,
    handleExplainMyPlan,
    handleCopyCommunityNote,
    handleUpdateInputs: (updater: (prev: HouseholdInputs) => HouseholdInputs) => {
      bumpDraftRevision();
      setInputs(updater);
    },
    handleToggleAvailableMode,
    handleSelectMobileTab: (tab: MobileTab) => {
      setMobileTab(tab);
      if (typeof window !== "undefined") window.scrollTo(0, 0);
    },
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
