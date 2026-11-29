"use client";

import { LockIcon } from "@/components/planner/LockIcon";
import { US_AQI_GENERAL_CAUTION } from "@/domain/constants";
import { formatProxyIntOrDec } from "@/domain/planner";
import { formatMinAs12h } from "@/domain/time";
import type { ComputedPlan } from "@/domain/types";

export interface LeadRecommendationProps {
  plan: ComputedPlan;
  baselineWalkRange: string;
  candidateWalkRange: string | null;
  pickupStart12h: string;
  pickupSupportedByPlan: boolean;
  hasEligibleWalkShift: boolean;
  effectivePreviewingWalk: boolean;
  isLoading?: boolean;
  extraClassName?: string;
  onPreviewWalk: () => void;
  onDismissWalkPreview: () => void;
  onApplyWalk: () => void;
  onUndoWalk: () => void;
  onSelectDemo: () => void;
  onRetryLive: () => void;
}

/**
 * Renders the primary household timing recommendation, state label, metrics,
 * fixed school-pickup reassurance, and preview/apply/undo controls.
 */
export function LeadRecommendation({
  plan,
  baselineWalkRange,
  candidateWalkRange,
  pickupStart12h,
  pickupSupportedByPlan,
  hasEligibleWalkShift,
  effectivePreviewingWalk,
  isLoading = false,
  extraClassName = "",
  onPreviewWalk,
  onDismissWalkPreview,
  onApplyWalk,
  onUndoWalk,
  onSelectDemo,
  onRetryLive,
}: LeadRecommendationProps) {
  const { snapshot, exposure, inputs } = plan;

  return (
    <div className={`hero-left ${extraClassName}`.trim()} data-testid="lead-recommendation">
      <div role="status" aria-live="polite">
        <LeadHeadlineBody
          snapshot={snapshot}
          exposure={exposure}
          walkStartMin={inputs.walkStartMin}
          baselineWalkRange={baselineWalkRange}
          candidateWalkRange={candidateWalkRange}
          pickupStart12h={pickupStart12h}
          pickupSupportedByPlan={pickupSupportedByPlan}
          hasEligibleWalkShift={hasEligibleWalkShift}
          effectivePreviewingWalk={effectivePreviewingWalk}
          isLoading={isLoading}
        />
      </div>

      <LeadActionControls
        mode={snapshot.mode}
        isLoading={isLoading}
        hasEligibleWalkShift={hasEligibleWalkShift}
        applied={exposure.applied}
        effectivePreviewingWalk={effectivePreviewingWalk}
        onPreviewWalk={onPreviewWalk}
        onDismissWalkPreview={onDismissWalkPreview}
        onApplyWalk={onApplyWalk}
        onUndoWalk={onUndoWalk}
        onSelectDemo={onSelectDemo}
        onRetryLive={onRetryLive}
      />
    </div>
  );
}

interface LeadBodyProps {
  snapshot: ComputedPlan["snapshot"];
  exposure: ComputedPlan["exposure"];
  walkStartMin: number;
  baselineWalkRange: string;
  candidateWalkRange: string | null;
  pickupStart12h: string;
  pickupSupportedByPlan: boolean;
  hasEligibleWalkShift: boolean;
  effectivePreviewingWalk: boolean;
  isLoading: boolean;
}

function LeadLoadingCard({ cityLabel }: { cityLabel: string }) {
  return (
    <>
      <div className="hero-kicker-row">
        <span className="tag tag-demo">Loading forecast</span>
      </div>
      <h2 className="hero-headline">Loading live forecast…</h2>
      <p className="hero-impact-text">Fetching hourly modeled PM₂.₅ and US AQI for {cityLabel}.</p>
    </>
  );
}

function LeadUnavailableCard({ reason }: { reason?: string }) {
  return (
    <>
      <div className="hero-kicker-row">
        <span className="tag tag-unavailable">Forecast unavailable</span>
      </div>
      <h2 className="hero-headline">Live forecast is unavailable right now.</h2>
      <p className="hero-impact-text">
        {reason ?? "Could not load regional forecast data."} Open the synthetic Delhi demo to review
        a household plan, or retry.
      </p>
    </>
  );
}

function LeadShiftCard({
  snapshot,
  exposure,
  baselineWalkRange,
  candidateWalkRange,
  pickupStart12h,
  pickupSupportedByPlan,
  effectivePreviewingWalk,
}: Omit<LeadBodyProps, "walkStartMin" | "hasEligibleWalkShift" | "isLoading">) {
  const candidate = exposure.candidate!;
  const stateLabel = exposure.applied
    ? "Applied"
    : effectivePreviewingWalk
      ? "Previewed"
      : "Suggested";
  const isBaselineElevated =
    exposure.baselineMaxUsAqi !== null && exposure.baselineMaxUsAqi >= US_AQI_GENERAL_CAUTION;

  return (
    <>
      <div className="hero-kicker-row">
        <span
          className={
            exposure.applied || effectivePreviewingWalk || !isBaselineElevated
              ? "teal-dot"
              : "caution-dot"
          }
          aria-hidden="true"
        />
        <span
          className="kicker"
          style={exposure.applied || effectivePreviewingWalk ? { color: "var(--teal)" } : undefined}
          data-testid="walk-state-label"
        >
          {stateLabel}
        </span>
        <span className="kicker" style={{ color: "var(--ink-secondary)" }}>
          · {snapshot.mode === "fixture" ? "Synthetic Delhi scenario" : snapshot.cityLabel}
        </span>
      </div>

      <h2 className="hero-headline">
        {exposure.applied
          ? `Walk moved to ${formatMinAs12h(candidate.startMin)}.`
          : `Move your walk to ${formatMinAs12h(candidate.startMin)}.`}
      </h2>

      <p className="hero-time-row tabular-nums">
        <span className="time-old-strike">{baselineWalkRange}</span>{" "}
        <span aria-hidden="true">→</span>{" "}
        <span className="time-new-teal">{candidateWalkRange}</span>
      </p>

      <p className="hero-impact-text">
        <strong>{Math.round(exposure.percentLower ?? 0)}% lower</strong> modeled outdoor exposure
        proxy for this walk.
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
          {formatProxyIntOrDec(candidate.proxyUgHm3)} µg·h/m³
        </strong>
        {" · "}Modelled US AQI: {candidate.maxUsAqi ?? "Unknown"}
      </p>

      {pickupSupportedByPlan && (
        <p className="hero-anchor-line">
          <LockIcon />
          <span>School pickup stays at {pickupStart12h}</span>
        </p>
      )}
    </>
  );
}

function LeadHeadlineBody(props: LeadBodyProps) {
  const { snapshot, exposure, hasEligibleWalkShift, candidateWalkRange, isLoading } = props;

  if (snapshot.mode === "unavailable") {
    return isLoading ? (
      <LeadLoadingCard cityLabel={snapshot.cityLabel} />
    ) : (
      <LeadUnavailableCard reason={snapshot.reason} />
    );
  }

  if (snapshot.mode === "stale" && !exposure.cautionPrimaryIndoor) {
    return (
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
    );
  }

  if (hasEligibleWalkShift && exposure.candidate && candidateWalkRange) {
    return <LeadShiftCard {...props} />;
  }

  if (exposure.cautionPrimaryIndoor) {
    return (
      <>
        <div className="hero-kicker-row">
          <span className="caution-dot" aria-hidden="true" />
          <span className="kicker" style={{ color: "var(--amber)" }} data-testid="walk-state-label">
            Caution
          </span>
        </div>
        <h2 className="hero-headline">Keep your flexible walk indoors or postpone it.</h2>
        <p className="hero-impact-text">{exposure.reason}</p>
        {exposure.candidate && candidateWalkRange && exposure.baselineProxy !== null && (
          <p className="hero-metric-line tabular-nums">
            Reference only ({candidateWalkRange}): {formatProxyIntOrDec(exposure.baselineProxy)} →{" "}
            {formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} µg·h/m³ (Modelled US AQI{" "}
            {exposure.candidate.maxUsAqi ?? "Unknown"}).
          </p>
        )}
        {props.pickupSupportedByPlan && (
          <p className="hero-anchor-line">
            <LockIcon />
            <span>School pickup stays at {props.pickupStart12h}</span>
          </p>
        )}
      </>
    );
  }

  return (
    <>
      <div className="hero-kicker-row">
        <span className="kicker" data-testid="walk-state-label">
          No shift available
        </span>
      </div>
      <h2 className="hero-headline">
        Keep your walk at {formatMinAs12h(props.walkStartMin)} for now.
      </h2>
      <p className="hero-impact-text">{exposure.reason}</p>
      {exposure.baselineProxy !== null && (
        <p className="hero-metric-line tabular-nums">
          Current walk exposure proxy: {formatProxyIntOrDec(exposure.baselineProxy)} µg·h/m³
        </p>
      )}
      {props.pickupSupportedByPlan && (
        <p className="hero-anchor-line">
          <LockIcon />
          <span>School pickup stays at {props.pickupStart12h}</span>
        </p>
      )}
    </>
  );
}

function LeadActionControls({
  mode,
  isLoading,
  hasEligibleWalkShift,
  applied,
  effectivePreviewingWalk,
  onPreviewWalk,
  onDismissWalkPreview,
  onApplyWalk,
  onUndoWalk,
  onSelectDemo,
  onRetryLive,
}: {
  mode: ComputedPlan["snapshot"]["mode"];
  isLoading: boolean;
  hasEligibleWalkShift: boolean;
  applied: boolean;
  effectivePreviewingWalk: boolean;
  onPreviewWalk: () => void;
  onDismissWalkPreview: () => void;
  onApplyWalk: () => void;
  onUndoWalk: () => void;
  onSelectDemo: () => void;
  onRetryLive: () => void;
}) {
  if (mode === "unavailable") {
    return (
      <div className="hero-actions">
        <button type="button" className="btn btn-primary btn-mobile-full" onClick={onSelectDemo}>
          Open Delhi demo
        </button>
        {!isLoading && (
          <button type="button" className="btn btn-mobile-full" onClick={onRetryLive}>
            Retry live forecast
          </button>
        )}
      </div>
    );
  }

  if (mode === "stale") {
    return (
      <div className="hero-actions">
        <button type="button" className="btn btn-primary btn-mobile-full" onClick={onRetryLive}>
          Retry live forecast
        </button>
        <button type="button" className="btn btn-mobile-full" onClick={onSelectDemo}>
          Open Delhi demo
        </button>
      </div>
    );
  }

  if (!hasEligibleWalkShift) {
    return (
      <div className="hero-actions">
        <span className="muted-text" style={{ fontSize: "0.84rem" }}>
          No outdoor walk shift recommended right now.
        </span>
      </div>
    );
  }

  if (applied) {
    return (
      <div className="hero-actions">
        <button type="button" className="btn" onClick={onUndoWalk}>
          Undo
        </button>
        <span className="muted-text" style={{ fontSize: "0.84rem" }}>
          Applied to today&apos;s plan.
        </span>
      </div>
    );
  }

  if (effectivePreviewingWalk) {
    return (
      <div className="hero-actions">
        <button type="button" className="btn btn-primary btn-mobile-full" onClick={onApplyWalk}>
          Apply change
        </button>
        <button type="button" className="btn btn-mobile-full" onClick={onDismissWalkPreview}>
          Dismiss preview
        </button>
      </div>
    );
  }

  return (
    <div className="hero-actions">
      <button type="button" className="btn btn-primary btn-mobile-full" onClick={onPreviewWalk}>
        Preview change →
      </button>
    </div>
  );
}
