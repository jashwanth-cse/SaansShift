"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CITY_LIST } from "@/data/cities";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan, formatProxyIntOrDec } from "@/domain/planner";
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
import { ForecastStrip } from "@/components/planner/ForecastStrip";
import { IndoorAndBriefPanel } from "@/components/planner/IndoorAndBriefPanel";
import { MobileBottomNav, type MobileTab } from "@/components/planner/MobileBottomNav";
import { RoutineLedger } from "@/components/planner/RoutineLedger";
import { WhyThisDrawer } from "@/components/planner/WhyThisDrawer";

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
  const windowEndTodayMs = istDayStart + walkWindowEndMin * 60_000;
  return nowMs >= windowEndTodayMs ? 1 : 0;
}

function LockIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect x="3" y="7" width="10" height="7" rx="1" stroke="currentColor" strokeWidth="1.5" />
      <path d="M5 7V5a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function SaansShiftWorkspace() {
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
          const parsed = JSON.parse(raw) as Partial<PersistedDraft>;
          if (parsed && parsed.version === DRAFT_SCHEMA_VERSION && parsed.inputs && parsed.selection) {
            setFixtureVariant(parsed.fixtureVariant ?? "oracle");
            setCityId(parsed.cityId ?? "delhi");
            setDayOffset(parsed.dayOffset ?? 0);
            setInputs({ ...DEFAULT_HOUSEHOLD_INPUTS, ...parsed.inputs });
            setSelection({ ...DEFAULT_SELECTION, ...parsed.selection });
            if (parsed.mode === "live") {
              setMode("live");
              void loadLiveForecast(parsed.cityId ?? "delhi", parsed.dayOffset);
            }
          }
        }
      } catch {
        // Ignore invalid draft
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
      // Ignore storage quota errors
    }
  }, [mode, fixtureVariant, cityId, dayOffset, inputs, selection]);

  const activeSnapshot: ForecastSnapshot = useMemo(() => {
    if (mode === "fixture") {
      return getDelhiFixtureSnapshot(fixtureVariant);
    }
    if (liveSnapshot && liveSnapshot.cityId === cityId) {
      return liveSnapshot;
    }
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
      version: `pending-${cityId}`,
      reason: isLoadingForecast
        ? "Loading live forecast…"
        : "Live forecast not loaded yet.",
      hourly: [],
    };
  }, [mode, fixtureVariant, liveSnapshot, cityId, isLoadingForecast]);

  const plan = useMemo(
    () => computeHouseholdPlan(activeSnapshot, inputs, selection, dayOffset),
    [activeSnapshot, inputs, selection, dayOffset],
  );

  function bumpDraftRevision() {
    setDraftRevision((prev) => prev + 1);
    briefRequestTokenRef.current += 1;
    setBriefResult(null);
    setPlanNotice(null);
    setBriefError(null);
    setCopyStatus("idle");
  }

  function handleSelectMobileTab(tab: MobileTab) {
    setMobileTab(tab);
    if (typeof window !== "undefined") {
      window.scrollTo(0, 0);
    }
  }

  async function handleInstallApp() {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstallPrompt(null);
    }
  }

  async function loadLiveForecast(targetCity: CityId, explicitDayOffset?: 0 | 1) {
    const reqToken = ++airRequestTokenRef.current;
    setIsLoadingForecast(true);
    setPlanNotice(null);

    try {
      const response = await fetch(`/api/air?city=${encodeURIComponent(targetCity)}`, {
        cache: "no-store",
      });
      const data = (await response.json()) as ForecastSnapshot;

      if (reqToken !== airRequestTokenRef.current) {
        return;
      }

      if (data && data.cityId === targetCity) {
        setLiveSnapshot(data);
        if (explicitDayOffset === undefined) {
          setDayOffset(defaultDayOffsetForLiveNow(data.referenceNowMs, inputs.walkWindowEndMin));
        }
      } else {
        setLiveSnapshot({
          mode: "unavailable",
          cityId: targetCity,
          cityLabel: CITY_LIST.find((c) => c.id === targetCity)?.label ?? targetCity,
          provider: "Open-Meteo (CAMS Global)",
          resolution: "CAMS ENSEMBLE (~45 km global model grid)",
          fetchedAtMs: null,
          validFromMs: null,
          validToMs: null,
          referenceNowMs: Date.now(),
          version: `error-${targetCity}-${Date.now()}`,
          reason: "Live forecast response was invalid.",
          hourly: [],
        });
      }
    } catch {
      if (reqToken !== airRequestTokenRef.current) {
        return;
      }
      setLiveSnapshot({
        mode: "unavailable",
        cityId: targetCity,
        cityLabel: CITY_LIST.find((c) => c.id === targetCity)?.label ?? targetCity,
        provider: "Open-Meteo (CAMS Global)",
        resolution: "CAMS ENSEMBLE (~45 km global model grid)",
        fetchedAtMs: null,
        validFromMs: null,
        validToMs: null,
        referenceNowMs: Date.now(),
        version: `network-err-${targetCity}-${Date.now()}`,
        reason: "Network error while fetching live forecast.",
        hourly: [],
      });
    } finally {
      if (reqToken === airRequestTokenRef.current) {
        setIsLoadingForecast(false);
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
      // ignore
    }
  }

  async function handleExplainMyPlan() {
    const reqToken = ++briefRequestTokenRef.current;
    const sentContext = {
      mode,
      cityId,
      draftRevision,
      forecastVersion: activeSnapshot.version,
    };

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

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        planChangedFromDraft: boolean;
        planChangeNotice: string | null;
        briefResult: ResolvedBrief;
        plan: { snapshot: ForecastSnapshot; selection: DraftSelection };
      };

      if (reqToken !== briefRequestTokenRef.current) {
        return;
      }

      if (sentContext.mode === "live" && data.plan?.snapshot) {
        setLiveSnapshot({
          ...data.plan.snapshot,
          hourly: activeSnapshot.hourly,
        });
      }

      if (data.planChangedFromDraft) {
        setPlanNotice(
          data.planChangeNotice ?? "Forecast updated and adjusted eligible actions.",
        );
        if (data.plan?.selection) {
          setSelection(data.plan.selection);
          setIsPreviewingWalk(false);
        }
      }

      setBriefResult(data.briefResult);
    } catch {
      if (reqToken !== briefRequestTokenRef.current) {
        return;
      }
      setBriefError("Could not generate an explanation right now. Please retry.");
    } finally {
      if (reqToken === briefRequestTokenRef.current) {
        setIsLoadingBrief(false);
      }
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
      // Fallback textarea
    }
    setCopyStatus("fallback");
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
      return {
        ...prev,
        availableModes: nextModes.length > 0 ? nextModes : ["car"],
      };
    });
    if (selection.selectedCommuteMode === targetMode) {
      setSelection((prev) => ({ ...prev, selectedCommuteMode: "car" }));
    }
  }

  const { exposure, commute, snapshot } = plan;
  const hasEligibleWalkShift =
    exposure.status === "comparable" &&
    exposure.candidate !== null &&
    exposure.candidate.eligibleToApply;

  const effectivePreviewingWalk = isPreviewingWalk && hasEligibleWalkShift && !exposure.applied;

  const walkStartForOverlapCheck =
    (effectivePreviewingWalk || exposure.applied) && exposure.candidate
      ? exposure.candidate.startMin
      : exposure.baselineStartMin;

  const walkStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    walkStartForOverlapCheck,
  );
  const walkEndMs = walkStartMs + inputs.walkDurationMin * 60_000;
  const pickupStartMs = istMinutesToUtcMs(
    snapshot.referenceNowMs,
    dayOffset,
    inputs.pickupStartMin,
  );
  const pickupEndMs = pickupStartMs + inputs.pickupDurationMin * 60_000;

  const pickupSupportedByPlan = !intervalsOverlap(
    walkStartMs,
    walkEndMs,
    pickupStartMs,
    pickupEndMs,
  );

  const baselineWalkRange = formatMinRange12h(
    exposure.baselineStartMin,
    inputs.walkDurationMin,
    dayOffset,
  );
  const candidateWalkRange = exposure.candidate
    ? formatMinRange12h(exposure.candidate.startMin, inputs.walkDurationMin, dayOffset)
    : null;

  const pickupRange = formatMinRange12h(
    inputs.pickupStartMin,
    inputs.pickupDurationMin,
    dayOffset,
  );
  const pickupStart12h = formatMinAs12h(inputs.pickupStartMin);

  const busOption = commute.options.find((o) => o.mode === "bus");
  const walkOption = commute.options.find((o) => o.mode === "walk");
  const metroOption = commute.options.find((o) => o.mode === "metro");
  const suggestedCommuteOption =
    commute.recommendedEstimate && commute.recommendedEstimate.mode !== "car"
      ? commute.recommendedEstimate
      : null;
  const effectivePreviewingCommute =
    isPreviewingCommute && !commute.applied && suggestedCommuteOption !== null;

  const statusBadge =
    snapshot.mode === "fixture"
      ? { label: "Demo (synthetic)", className: "tag tag-demo" }
      : snapshot.mode === "fresh"
        ? { label: "Live CAMS", className: "tag tag-live" }
        : snapshot.mode === "stale"
          ? { label: "Stale forecast", className: "tag tag-caution" }
          : { label: "Unavailable", className: "tag tag-unavailable" };

  return (
    <main className="broadsheet-shell">
      <a href="#dispatch" className="skip-link">
        Skip to main content
      </a>

      {/* 1. Compact Editorial Top Bar */}
      <header className="app-bar">
        <div className="app-brand-wrap">
          <h1 className="app-brand">
            <span>SaansShift</span>
            <span className="brand-dot" aria-hidden="true" />
          </h1>
          <span className="brand-edition">Household Air Quality Planner</span>
        </div>

        <div className="app-bar-controls">
          <label className="sr-only" htmlFor="appbar-city">
            City
          </label>
          <select
            id="appbar-city"
            aria-label="City"
            className="select-bare"
            value={cityId}
            onChange={(e) => handleSelectLive(e.target.value as CityId)}
          >
            {CITY_LIST.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>

          <div className="segmented" role="group" aria-label="Forecast data source">
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={mode === "fixture"}
              onClick={() => handleSelectDemo(fixtureVariant)}
            >
              Demo
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={mode === "live"}
              onClick={() => handleSelectLive(cityId)}
            >
              Live
            </button>
          </div>

          <span className={statusBadge.className} data-testid="data-mode-badge">
            {statusBadge.label}
          </span>
        </div>
      </header>

      <nav className="desktop-nav" aria-label="Section navigation" data-testid="desktop-nav">
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
          <a href="#dispatch" className="desktop-nav-link">
            Dispatch
          </a>
          <a href="#forecast" className="desktop-nav-link">
            Forecast
          </a>
          <a href="#routine" className="desktop-nav-link">
            Routine
          </a>
          <a href="#athome" className="desktop-nav-link">
            At Home &amp; AI
          </a>
          <Link href="/methodology" className="desktop-nav-link">
            Methodology &amp; sources
          </Link>
        </div>
        {installPrompt && (
          <button type="button" className="btn btn-small" onClick={() => void handleInstallApp()}>
            Install app
          </button>
        )}
      </nav>

      {/* 2. Lead Editorial Recommendation & Compact Forecast */}
      <section
        id="dispatch"
        className={`hero-dispatch ${
          mobileTab !== "dispatch" && mobileTab !== "forecast" ? "mobile-tab-hidden" : ""
        }`}
        aria-label="Primary recommendation and hourly forecast"
      >
        <div
          className={`hero-left ${mobileTab !== "dispatch" ? "mobile-tab-hidden" : ""}`}
          data-testid="lead-recommendation"
        >
          <div role="status" aria-live="polite">
            {snapshot.mode === "unavailable" ? (
              <>
                <div className="hero-kicker-row">
                  <span className="tag tag-unavailable">Forecast unavailable</span>
                </div>
                <h2 className="hero-headline">Live forecast is unavailable right now.</h2>
                <p className="hero-impact-text">
                  {snapshot.reason ?? "Could not load regional forecast data."}{" "}
                  Open the synthetic Delhi demo to review a household plan, or retry.
                </p>
              </>
            ) : snapshot.mode === "stale" ? (
              <>
                <div className="hero-kicker-row">
                  <span className="caution-dot" aria-hidden="true" />
                  <span className="kicker" style={{ color: "var(--amber)" }}>
                    Caution · Stale forecast
                  </span>
                </div>
                <h2 className="hero-headline">Keep your current walk plan while data is stale.</h2>
                <p className="hero-impact-text">{exposure.reason}</p>
                {exposure.baselineProxy !== null && (
                  <p className="hero-metric-line tabular-nums">
                    Current walk exposure proxy: {formatProxyIntOrDec(exposure.baselineProxy)} µg·h/m³
                  </p>
                )}
              </>
            ) : hasEligibleWalkShift && exposure.candidate && candidateWalkRange ? (
              <>
                <div className="hero-kicker-row">
                  {exposure.applied ? (
                    <>
                      <span className="teal-dot" aria-hidden="true" />
                      <span
                        className="kicker"
                        style={{ color: "var(--teal)" }}
                        data-testid="walk-state-label"
                      >
                        Applied
                      </span>
                    </>
                  ) : effectivePreviewingWalk ? (
                    <>
                      <span className="teal-dot" aria-hidden="true" />
                      <span
                        className="kicker"
                        style={{ color: "var(--teal)" }}
                        data-testid="walk-state-label"
                      >
                        Previewed
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        className={
                          exposure.baselineMaxUsAqi !== null && exposure.baselineMaxUsAqi >= 101
                            ? "caution-dot"
                            : "teal-dot"
                        }
                        aria-hidden="true"
                      />
                      <span className="kicker" data-testid="walk-state-label">
                        Suggested
                      </span>
                    </>
                  )}
                  <span className="kicker" style={{ color: "var(--ink-secondary)" }}>
                    · {snapshot.mode === "fixture" ? "Synthetic Delhi scenario" : snapshot.cityLabel}
                  </span>
                </div>

                <h2 className="hero-headline">
                  {exposure.applied
                    ? `Walk moved to ${formatMinAs12h(exposure.candidate.startMin)}.`
                    : `Move your walk to ${formatMinAs12h(exposure.candidate.startMin)}.`}
                </h2>

                <p className="hero-time-row tabular-nums">
                  <span className="time-old-strike">{baselineWalkRange}</span>{" "}
                  <span aria-hidden="true">→</span>{" "}
                  <span className="time-new-teal">{candidateWalkRange}</span>
                </p>

                <p className="hero-impact-text">
                  <strong>{Math.round(exposure.percentLower ?? 0)}% lower</strong> modeled outdoor
                  exposure proxy for this walk.
                </p>

                <p className="hero-metric-line tabular-nums" data-testid="lead-metric-line">
                  {exposure.applied
                    ? "Current plan impact"
                    : effectivePreviewingWalk
                      ? "Previewed impact (not yet applied)"
                      : "Suggested impact"}
                  :{" "}
                  <strong style={{ color: "var(--ink-primary)" }}>
                    {formatProxyIntOrDec(exposure.baselineProxy)} →{" "}
                    {formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} µg·h/m³
                  </strong>
                  {" · "}Modelled US AQI: {exposure.candidate.maxUsAqi ?? "Unknown"}
                </p>

                {pickupSupportedByPlan && (
                  <p className="hero-anchor-line">
                    <LockIcon />
                    <span>School pickup stays at {pickupStart12h}</span>
                  </p>
                )}
              </>
            ) : exposure.status === "comparable" && exposure.cautionPrimaryIndoor ? (
              <>
                <div className="hero-kicker-row">
                  <span className="caution-dot" aria-hidden="true" />
                  <span
                    className="kicker"
                    style={{ color: "var(--amber)" }}
                    data-testid="walk-state-label"
                  >
                    Caution
                  </span>
                </div>
                <h2 className="hero-headline">Keep your flexible walk indoors or postpone it.</h2>
                <p className="hero-impact-text">{exposure.reason}</p>
                {exposure.candidate && candidateWalkRange && exposure.baselineProxy !== null && (
                  <p className="hero-metric-line tabular-nums">
                    Reference only ({candidateWalkRange}):{" "}
                    {formatProxyIntOrDec(exposure.baselineProxy)} →{" "}
                    {formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} µg·h/m³ (Modelled US AQI{" "}
                    {exposure.candidate.maxUsAqi ?? "Unknown"}).
                  </p>
                )}
                {pickupSupportedByPlan && (
                  <p className="hero-anchor-line">
                    <LockIcon />
                    <span>School pickup stays at {pickupStart12h}</span>
                  </p>
                )}
              </>
            ) : (
              <>
                <div className="hero-kicker-row">
                  <span className="kicker" data-testid="walk-state-label">
                    No shift available
                  </span>
                </div>
                <h2 className="hero-headline">
                  Keep your walk at {formatMinAs12h(inputs.walkStartMin)} for now.
                </h2>
                <p className="hero-impact-text">{exposure.reason}</p>
                {exposure.baselineProxy !== null && (
                  <p className="hero-metric-line tabular-nums">
                    Current walk exposure proxy: {formatProxyIntOrDec(exposure.baselineProxy)} µg·h/m³
                  </p>
                )}
                {pickupSupportedByPlan && (
                  <p className="hero-anchor-line">
                    <LockIcon />
                    <span>School pickup stays at {pickupStart12h}</span>
                  </p>
                )}
              </>
            )}
          </div>

          <div className="hero-actions">
            {snapshot.mode === "unavailable" ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-mobile-full"
                  onClick={() => handleSelectDemo("oracle")}
                >
                  Open Delhi demo
                </button>
                <button
                  type="button"
                  className="btn btn-mobile-full"
                  onClick={() => void loadLiveForecast(cityId, dayOffset)}
                >
                  Retry live forecast
                </button>
              </>
            ) : snapshot.mode === "stale" ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-mobile-full"
                  onClick={() => void loadLiveForecast(cityId, dayOffset)}
                >
                  Retry live forecast
                </button>
                <button
                  type="button"
                  className="btn btn-mobile-full"
                  onClick={() => handleSelectDemo("oracle")}
                >
                  Open Delhi demo
                </button>
              </>
            ) : hasEligibleWalkShift ? (
              exposure.applied ? (
                <>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      bumpDraftRevision();
                      setIsPreviewingWalk(false);
                      setSelection((prev) => ({ ...prev, applyWalkShift: false }));
                    }}
                  >
                    Undo
                  </button>
                  <span className="muted-text" style={{ fontSize: "0.84rem" }}>
                    Applied to today&apos;s plan.
                  </span>
                </>
              ) : effectivePreviewingWalk ? (
                <>
                  <button
                    type="button"
                    className="btn btn-primary btn-mobile-full"
                    onClick={() => {
                      bumpDraftRevision();
                      setIsPreviewingWalk(false);
                      setSelection((prev) => ({ ...prev, applyWalkShift: true }));
                    }}
                  >
                    Apply change
                  </button>
                  <button
                    type="button"
                    className="btn btn-mobile-full"
                    onClick={() => setIsPreviewingWalk(false)}
                  >
                    Dismiss preview
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-mobile-full"
                  onClick={() => setIsPreviewingWalk(true)}
                >
                  Preview change →
                </button>
              )
            ) : (
              <span className="muted-text" style={{ fontSize: "0.84rem" }}>
                No outdoor walk shift recommended right now.
              </span>
            )}
          </div>
        </div>

        <ForecastStrip
          plan={plan}
          dayOffset={dayOffset}
          isPreviewingWalk={effectivePreviewingWalk}
          isLoading={isLoadingForecast}
          forceShowTable={mobileTab === "forecast"}
          extraClassName={
            mobileTab !== "dispatch" && mobileTab !== "forecast" ? "mobile-tab-hidden" : ""
          }
          onSwitchToDemo={() => handleSelectDemo("oracle")}
          onRetryLive={() => void loadLiveForecast(cityId, dayOffset)}
        />
      </section>

      {/* 3. Unified Hairline-Divided Routine Ledger */}
      <RoutineLedger
        plan={plan}
        mode={mode}
        fixtureVariant={fixtureVariant}
        dayOffset={dayOffset}
        inputs={inputs}
        baselineWalkRange={baselineWalkRange}
        candidateWalkRange={candidateWalkRange}
        pickupRange={pickupRange}
        hasEligibleWalkShift={hasEligibleWalkShift}
        effectivePreviewingWalk={effectivePreviewingWalk}
        suggestedCommuteOption={suggestedCommuteOption}
        effectivePreviewingCommute={effectivePreviewingCommute}
        busOption={busOption}
        walkOption={walkOption}
        metroOption={metroOption}
        extraClassName={mobileTab !== "routine" ? "mobile-tab-hidden" : ""}
        onPreviewWalk={() => setIsPreviewingWalk(true)}
        onDismissWalkPreview={() => setIsPreviewingWalk(false)}
        onApplyWalk={() => {
          bumpDraftRevision();
          setIsPreviewingWalk(false);
          setSelection((prev) => ({ ...prev, applyWalkShift: true }));
        }}
        onUndoWalk={() => {
          bumpDraftRevision();
          setIsPreviewingWalk(false);
          setSelection((prev) => ({ ...prev, applyWalkShift: false }));
        }}
        onPreviewCommute={() => setIsPreviewingCommute(true)}
        onDismissCommutePreview={() => setIsPreviewingCommute(false)}
        onApplyCommute={(targetMode) => {
          bumpDraftRevision();
          setIsPreviewingCommute(false);
          setSelection((prev) => ({ ...prev, selectedCommuteMode: targetMode }));
        }}
        onUndoCommute={() => {
          bumpDraftRevision();
          setIsPreviewingCommute(false);
          setSelection((prev) => ({ ...prev, selectedCommuteMode: "car" }));
        }}
        onToggleAvailableMode={handleToggleAvailableMode}
        onUpdateInputs={handleUpdateInputs}
        onSelectDemoScenario={handleSelectDemo}
        onChangeDayOffset={(nextDay) => {
          bumpDraftRevision();
          setDayOffset(nextDay);
        }}
        onResetPlan={handleResetPlan}
      />

      {/* 4. Indoor Actions + Grounded Plan Summary */}
      <IndoorAndBriefPanel
        plan={plan}
        inputs={inputs}
        briefResult={briefResult}
        isLoadingBrief={isLoadingBrief}
        planNotice={planNotice}
        briefError={briefError}
        copyStatus={copyStatus}
        extraClassName={mobileTab !== "athome" ? "mobile-tab-hidden" : ""}
        onUpdateInputs={handleUpdateInputs}
        onExplainMyPlan={() => void handleExplainMyPlan()}
        onCopyCommunityNote={() => void handleCopyCommunityNote()}
      />

      {/* 5. Quiet Colophon Footer */}
      <footer className={`colophon ${mobileTab !== "athome" ? "mobile-tab-hidden" : ""}`}>
        <span>
          Modeled ambient proxy only — not a medical or indoor sensor reading. Check official CPCB
          advisories.
        </span>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn-link" onClick={() => setWhyOpen(true)}>
            Inspect fact bundle
          </button>
          <Link href="/methodology">Methodology &amp; sources</Link>
        </div>
      </footer>

      <MobileBottomNav activeTab={mobileTab} onSelectTab={handleSelectMobileTab} />

      <WhyThisDrawer open={whyOpen} onClose={() => setWhyOpen(false)} plan={plan} />
    </main>
  );
}
