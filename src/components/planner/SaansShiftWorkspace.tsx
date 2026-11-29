"use client";

import Link from "next/link";
import { CITY_LIST } from "@/data/cities";
import type { CityId } from "@/domain/types";
import { ForecastStrip } from "@/components/planner/ForecastStrip";
import { IndoorAndBriefPanel } from "@/components/planner/IndoorAndBriefPanel";
import { LeadRecommendation } from "@/components/planner/LeadRecommendation";
import { MobileBottomNav } from "@/components/planner/MobileBottomNav";
import { RoutineLedger } from "@/components/planner/RoutineLedger";
import { WhyThisDrawer } from "@/components/planner/WhyThisDrawer";
import { usePlannerController } from "@/hooks/usePlannerController";

function getStatusBadge(
  mode: "fixture" | "fresh" | "stale" | "unavailable",
  isLoadingForecast: boolean,
) {
  if (mode === "fixture") return { label: "Demo (synthetic)", className: "tag tag-demo" };
  if (mode === "fresh") return { label: "Live CAMS", className: "tag tag-live" };
  if (mode === "stale") return { label: "Stale forecast", className: "tag tag-caution" };
  if (isLoadingForecast) return { label: "Loading forecast", className: "tag tag-demo" };
  return { label: "Unavailable", className: "tag tag-unavailable" };
}

/**
 * Primary SaansShift household planner workspace coordinating header provenance,
 * primary dispatch recommendation, hourly forecast, routine ledger, indoor actions,
 * and grounded Gemini brief generation.
 */
export function SaansShiftWorkspace() {
  const c = usePlannerController();
  const { plan } = c;
  const statusBadge = getStatusBadge(plan.snapshot.mode, c.isLoadingForecast);

  return (
    <main className="broadsheet-shell">
      <a href={`#${c.mobileTab === "forecast" ? "forecast" : c.mobileTab}`} className="skip-link">
        Skip to main content
      </a>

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
            value={c.cityId}
            onChange={(e) => c.handleSelectLive(e.target.value as CityId)}
          >
            {CITY_LIST.map((city) => (
              <option key={city.id} value={city.id}>
                {city.label}
              </option>
            ))}
          </select>

          <div className="segmented" role="group" aria-label="Forecast data source">
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={c.mode === "fixture"}
              onClick={() => c.handleSelectDemo(c.fixtureVariant)}
            >
              Demo
            </button>
            <button
              type="button"
              className="segmented-btn"
              aria-pressed={c.mode === "live"}
              onClick={() => c.handleSelectLive(c.cityId)}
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
        {c.installPrompt && (
          <button type="button" className="btn btn-small" onClick={() => void c.handleInstallApp()}>
            Install app
          </button>
        )}
      </nav>

      <section
        id="dispatch"
        tabIndex={-1}
        className={`hero-dispatch ${
          c.mobileTab !== "dispatch" && c.mobileTab !== "forecast" ? "mobile-tab-hidden" : ""
        }`}
        aria-label="Primary recommendation and hourly forecast"
      >
        <LeadRecommendation
          plan={plan}
          baselineWalkRange={c.baselineWalkRange}
          candidateWalkRange={c.candidateWalkRange}
          pickupStart12h={c.pickupStart12h}
          pickupSupportedByPlan={c.pickupSupportedByPlan}
          hasEligibleWalkShift={c.hasEligibleWalkShift}
          effectivePreviewingWalk={c.effectivePreviewingWalk}
          isLoading={c.isLoadingForecast}
          extraClassName={c.mobileTab !== "dispatch" ? "mobile-tab-hidden" : ""}
          onPreviewWalk={c.previewWalk}
          onDismissWalkPreview={c.dismissWalkPreview}
          onApplyWalk={c.applyWalk}
          onUndoWalk={c.undoWalk}
          onSelectDemo={() => c.handleSelectDemo("oracle")}
          onRetryLive={() => void c.loadLiveForecast(c.cityId, c.dayOffset)}
        />

        <ForecastStrip
          plan={plan}
          dayOffset={c.dayOffset}
          isPreviewingWalk={c.effectivePreviewingWalk}
          isLoading={c.isLoadingForecast}
          forceShowTable={c.mobileTab === "forecast"}
          extraClassName={
            c.mobileTab !== "dispatch" && c.mobileTab !== "forecast" ? "mobile-tab-hidden" : ""
          }
          onSwitchToDemo={() => c.handleSelectDemo("oracle")}
          onRetryLive={() => void c.loadLiveForecast(c.cityId, c.dayOffset)}
        />
      </section>

      <RoutineLedger
        plan={plan}
        mode={c.mode}
        fixtureVariant={c.fixtureVariant}
        dayOffset={c.dayOffset}
        inputs={c.inputs}
        baselineWalkRange={c.baselineWalkRange}
        candidateWalkRange={c.candidateWalkRange}
        pickupRange={c.pickupRange}
        hasEligibleWalkShift={c.hasEligibleWalkShift}
        effectivePreviewingWalk={c.effectivePreviewingWalk}
        suggestedCommuteOption={c.suggestedCommuteOption}
        effectivePreviewingCommute={c.effectivePreviewingCommute}
        busOption={c.busOption}
        walkOption={c.walkOption}
        metroOption={c.metroOption}
        extraClassName={c.mobileTab !== "routine" ? "mobile-tab-hidden" : ""}
        onPreviewWalk={c.previewWalk}
        onDismissWalkPreview={c.dismissWalkPreview}
        onApplyWalk={c.applyWalk}
        onUndoWalk={c.undoWalk}
        onPreviewCommute={c.previewCommute}
        onDismissCommutePreview={c.dismissCommutePreview}
        onApplyCommute={c.applyCommute}
        onUndoCommute={c.undoCommute}
        onToggleAvailableMode={c.handleToggleAvailableMode}
        onUpdateInputs={c.handleUpdateInputs}
        onSelectDemoScenario={c.handleSelectDemo}
        onChangeDayOffset={c.changeDayOffset}
        onResetPlan={c.handleResetPlan}
      />

      <IndoorAndBriefPanel
        plan={plan}
        inputs={c.inputs}
        briefResult={c.briefResult}
        isLoadingBrief={c.isLoadingBrief}
        planNotice={c.planNotice}
        briefError={c.briefError}
        copyStatus={c.copyStatus}
        extraClassName={c.mobileTab !== "athome" ? "mobile-tab-hidden" : ""}
        onUpdateInputs={c.handleUpdateInputs}
        onExplainMyPlan={() => void c.handleExplainMyPlan()}
        onCopyCommunityNote={() => void c.handleCopyCommunityNote()}
      />

      <footer className={`colophon ${c.mobileTab !== "athome" ? "mobile-tab-hidden" : ""}`}>
        <span>
          Modeled ambient proxy only — not a medical or indoor sensor reading. Check official CPCB
          advisories.
        </span>
        <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn-link" onClick={() => c.setWhyOpen(true)}>
            Inspect fact bundle
          </button>
          <Link href="/methodology">Methodology &amp; sources</Link>
        </div>
      </footer>

      <MobileBottomNav activeTab={c.mobileTab} onSelectTab={c.handleSelectMobileTab} />

      <WhyThisDrawer open={c.whyOpen} onClose={() => c.setWhyOpen(false)} plan={plan} />
    </main>
  );
}
