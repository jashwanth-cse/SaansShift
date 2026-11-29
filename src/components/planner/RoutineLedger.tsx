"use client";

import { LockIcon } from "@/components/planner/LockIcon";
import { RoutineDisclosures } from "@/components/planner/RoutineDisclosures";
import { formatProxyIntOrDec, formatRounded } from "@/domain/planner";
import type {
  CommuteMode,
  CommuteModeEstimate,
  ComputedPlan,
  FixtureVariant,
  HouseholdInputs,
} from "@/domain/types";

export interface RoutineLedgerProps {
  plan: ComputedPlan;
  mode: "fixture" | "live";
  fixtureVariant: FixtureVariant;
  dayOffset: 0 | 1;
  inputs: HouseholdInputs;
  baselineWalkRange: string;
  candidateWalkRange: string | null;
  pickupRange: string;
  hasEligibleWalkShift: boolean;
  effectivePreviewingWalk: boolean;
  suggestedCommuteOption: CommuteModeEstimate | null;
  effectivePreviewingCommute: boolean;
  busOption?: CommuteModeEstimate;
  walkOption?: CommuteModeEstimate;
  metroOption?: CommuteModeEstimate;
  extraClassName?: string;
  onPreviewWalk: () => void;
  onDismissWalkPreview: () => void;
  onApplyWalk: () => void;
  onUndoWalk: () => void;
  onPreviewCommute: () => void;
  onDismissCommutePreview: () => void;
  onApplyCommute: (targetMode: CommuteMode) => void;
  onUndoCommute: () => void;
  onToggleAvailableMode: (targetMode: Exclude<CommuteMode, "car">) => void;
  onUpdateInputs: (updater: (prev: HouseholdInputs) => HouseholdInputs) => void;
  onSelectDemoScenario: (variant: FixtureVariant) => void;
  onChangeDayOffset: (nextDay: 0 | 1) => void;
  onResetPlan: () => void;
}

function formatDeltaPhrase(deltaKgCo2: number): string {
  return deltaKgCo2 >= 0
    ? `${formatRounded(deltaKgCo2, 2)} kg lower`
    : `${formatRounded(Math.abs(deltaKgCo2), 2)} kg higher`;
}

function RoutineWalkRow({
  exposure,
  baselineWalkRange,
  candidateWalkRange,
  hasEligibleWalkShift,
  effectivePreviewingWalk,
  onPreviewWalk,
  onDismissWalkPreview,
  onApplyWalk,
  onUndoWalk,
}: Pick<
  RoutineLedgerProps,
  | "baselineWalkRange"
  | "candidateWalkRange"
  | "hasEligibleWalkShift"
  | "effectivePreviewingWalk"
  | "onPreviewWalk"
  | "onDismissWalkPreview"
  | "onApplyWalk"
  | "onUndoWalk"
> & { exposure: ComputedPlan["exposure"] }) {
  const walkChanged = effectivePreviewingWalk || exposure.applied;
  const statusLabel = exposure.applied
    ? "Applied"
    : effectivePreviewingWalk
      ? "Previewed"
      : hasEligibleWalkShift
        ? "Shift suggested"
        : exposure.cautionPrimaryIndoor
          ? "Caution"
          : "Current";

  return (
    <li
      className={`routine-row ${walkChanged ? "routine-row-changed" : ""}`}
      data-testid="timeline-walk-row"
    >
      <div className="routine-title-block">
        <span className="routine-title">Outdoor walk</span>
        <span
          className="kicker"
          style={{
            color: walkChanged
              ? "var(--teal)"
              : exposure.cautionPrimaryIndoor
                ? "var(--amber)"
                : "var(--ink-secondary)",
          }}
        >
          {statusLabel}
        </span>
      </div>

      <div className="tabular-nums">
        {walkChanged ? (
          <span>
            <span className="muted-text" style={{ textDecoration: "line-through" }}>
              {baselineWalkRange}
            </span>{" "}
            → <strong style={{ color: "var(--teal)" }}>{candidateWalkRange}</strong>
          </span>
        ) : (
          <span>{baselineWalkRange}</span>
        )}
      </div>

      <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
        {walkChanged ? (
          <>
            <strong>
              {formatProxyIntOrDec(exposure.baselineProxy)} →{" "}
              {formatProxyIntOrDec(exposure.candidate!.proxyUgHm3)} µg·h/m³
            </strong>{" "}
            <span className="muted-text">
              ({Math.round(exposure.percentLower ?? 0)}% lower ·{" "}
              {exposure.applied ? "Current plan" : "Previewed"})
            </span>
          </>
        ) : (
          <span>
            {formatProxyIntOrDec(exposure.baselineProxy)} µg·h/m³
            {hasEligibleWalkShift && exposure.candidate
              ? ` · Suggested ${candidateWalkRange} (${formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} µg·h/m³)`
              : ""}
          </span>
        )}
      </div>

      <div className="routine-actions">
        {hasEligibleWalkShift &&
          (exposure.applied ? (
            <button type="button" className="btn btn-small" onClick={onUndoWalk}>
              Undo
            </button>
          ) : effectivePreviewingWalk ? (
            <>
              <button type="button" className="btn btn-primary btn-small" onClick={onApplyWalk}>
                Apply change
              </button>
              <button type="button" className="btn btn-small" onClick={onDismissWalkPreview}>
                Dismiss
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-secondary-teal btn-small"
              onClick={onPreviewWalk}
            >
              Preview change
            </button>
          ))}
      </div>
    </li>
  );
}

function CommuteModeCell({
  commute,
  inputs,
  effectivePreviewingCommute,
  suggestedCommuteOption,
}: {
  commute: ComputedPlan["commute"];
  inputs: HouseholdInputs;
  effectivePreviewingCommute: boolean;
  suggestedCommuteOption: CommuteModeEstimate | null;
}) {
  if (commute.applied) {
    return (
      <div>
        <span className="muted-text">Petrol hatchback</span> →{" "}
        <strong style={{ color: "var(--teal)" }}>{commute.selectedEstimate.label}</strong>
      </div>
    );
  }
  if (effectivePreviewingCommute && suggestedCommuteOption) {
    return (
      <div>
        <span className="muted-text">Petrol hatchback</span> →{" "}
        <strong style={{ color: "var(--teal)" }}>{suggestedCommuteOption.label}</strong>
      </div>
    );
  }
  return (
    <div>
      Petrol hatchback ·{" "}
      <span className="muted-text">
        {inputs.oneWayKm} km ({inputs.carPassengers}{" "}
        {inputs.carPassengers === 1 ? "occupant" : "occupants"})
      </span>
    </div>
  );
}

function CommuteComparisonLine({
  baselineKgCo2,
  targetKgCo2,
  suffix,
}: {
  baselineKgCo2: number;
  targetKgCo2: number;
  suffix: string;
}) {
  const delta = baselineKgCo2 - targetKgCo2;
  return (
    <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
      <strong>
        {formatRounded(baselineKgCo2, 2)} → {formatRounded(targetKgCo2, 2)} kg CO₂
      </strong>{" "}
      <span className="muted-text">
        ({formatDeltaPhrase(delta)} {suffix})
      </span>
    </div>
  );
}

function CommuteMetricCell({
  commute,
  effectivePreviewingCommute,
  suggestedCommuteOption,
}: {
  commute: ComputedPlan["commute"];
  effectivePreviewingCommute: boolean;
  suggestedCommuteOption: CommuteModeEstimate | null;
}) {
  if (commute.applied) {
    if (commute.selectedEstimate.roundTripKgCo2 !== null) {
      return (
        <CommuteComparisonLine
          baselineKgCo2={commute.baselineKgCo2}
          targetKgCo2={commute.selectedEstimate.roundTripKgCo2}
          suffix="· Current plan"
        />
      );
    }
    return (
      <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
        <span>{commute.selectedEstimate.qualitativeNote}</span>
      </div>
    );
  }

  if (effectivePreviewingCommute && suggestedCommuteOption) {
    return suggestedCommuteOption.roundTripKgCo2 !== null ? (
      <CommuteComparisonLine
        baselineKgCo2={commute.baselineKgCo2}
        targetKgCo2={suggestedCommuteOption.roundTripKgCo2}
        suffix="· Previewed"
      />
    ) : (
      <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
        <span>{suggestedCommuteOption.qualitativeNote}</span>
      </div>
    );
  }

  if (suggestedCommuteOption && suggestedCommuteOption.roundTripKgCo2 !== null) {
    return (
      <CommuteComparisonLine
        baselineKgCo2={commute.baselineKgCo2}
        targetKgCo2={suggestedCommuteOption.roundTripKgCo2}
        suffix={`via ${suggestedCommuteOption.label.toLowerCase()}`}
      />
    );
  }

  return (
    <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
      <span>{formatRounded(commute.baselineKgCo2, 2)} kg CO₂</span>
    </div>
  );
}

function RoutineCommuteRow({
  commute,
  inputs,
  suggestedCommuteOption,
  effectivePreviewingCommute,
  onPreviewCommute,
  onDismissCommutePreview,
  onApplyCommute,
  onUndoCommute,
}: Pick<
  RoutineLedgerProps,
  | "inputs"
  | "suggestedCommuteOption"
  | "effectivePreviewingCommute"
  | "onPreviewCommute"
  | "onDismissCommutePreview"
  | "onApplyCommute"
  | "onUndoCommute"
> & { commute: ComputedPlan["commute"] }) {
  const commuteChanged = effectivePreviewingCommute || commute.applied;

  return (
    <li
      className={`routine-row ${commuteChanged ? "routine-row-changed" : ""}`}
      data-testid="timeline-commute-row"
    >
      <div className="routine-title-block">
        <span className="routine-title">Commute</span>
        <span
          className="kicker"
          style={{ color: commuteChanged ? "var(--teal)" : "var(--ink-secondary)" }}
        >
          {commute.applied
            ? "Applied"
            : effectivePreviewingCommute
              ? "Previewed"
              : suggestedCommuteOption
                ? "Route alternative"
                : "Current"}
        </span>
      </div>

      <CommuteModeCell
        commute={commute}
        inputs={inputs}
        effectivePreviewingCommute={effectivePreviewingCommute}
        suggestedCommuteOption={suggestedCommuteOption}
      />

      <div role="status" aria-live="polite" aria-atomic="true">
        <CommuteMetricCell
          commute={commute}
          effectivePreviewingCommute={effectivePreviewingCommute}
          suggestedCommuteOption={suggestedCommuteOption}
        />
      </div>

      <div className="routine-actions">
        {commute.applied ? (
          <button type="button" className="btn btn-small" onClick={onUndoCommute}>
            Undo
          </button>
        ) : effectivePreviewingCommute && suggestedCommuteOption ? (
          <>
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => onApplyCommute(suggestedCommuteOption.mode)}
            >
              Apply change
            </button>
            <button type="button" className="btn btn-small" onClick={onDismissCommutePreview}>
              Dismiss
            </button>
          </>
        ) : (
          suggestedCommuteOption && (
            <button
              type="button"
              className="btn btn-secondary-teal btn-small"
              onClick={onPreviewCommute}
            >
              Preview change
            </button>
          )
        )}
      </div>
    </li>
  );
}

/**
 * Hairline-divided routine ledger comparing baseline vs. proposed schedules across
 * outdoor walk timing, round-trip commute emissions, and locked fixed commitments.
 */
export function RoutineLedger(props: RoutineLedgerProps) {
  const {
    plan,
    mode,
    fixtureVariant,
    dayOffset,
    inputs,
    pickupRange,
    suggestedCommuteOption,
    busOption,
    walkOption,
    metroOption,
    extraClassName = "",
    onApplyCommute,
    onToggleAvailableMode,
    onUpdateInputs,
    onSelectDemoScenario,
    onChangeDayOffset,
    onResetPlan,
  } = props;

  return (
    <section
      id="routine"
      tabIndex={-1}
      className={`routine-section ${extraClassName}`.trim()}
      aria-labelledby="routine-heading"
    >
      <div className="routine-header">
        <h2 id="routine-heading" className="editorial-h2">
          {dayOffset === 1 ? "Tomorrow's routine" : "Today's routine"}
        </h2>
        <span className="kicker">3 scheduled blocks</span>
      </div>

      <ul className="routine-rows" data-testid="routine-timeline">
        <RoutineWalkRow
          exposure={plan.exposure}
          baselineWalkRange={props.baselineWalkRange}
          candidateWalkRange={props.candidateWalkRange}
          hasEligibleWalkShift={props.hasEligibleWalkShift}
          effectivePreviewingWalk={props.effectivePreviewingWalk}
          onPreviewWalk={props.onPreviewWalk}
          onDismissWalkPreview={props.onDismissWalkPreview}
          onApplyWalk={props.onApplyWalk}
          onUndoWalk={props.onUndoWalk}
        />

        <RoutineCommuteRow
          commute={plan.commute}
          inputs={inputs}
          suggestedCommuteOption={suggestedCommuteOption}
          effectivePreviewingCommute={props.effectivePreviewingCommute}
          onPreviewCommute={props.onPreviewCommute}
          onDismissCommutePreview={props.onDismissCommutePreview}
          onApplyCommute={onApplyCommute}
          onUndoCommute={props.onUndoCommute}
        />

        <li className="routine-row" data-testid="timeline-pickup-row">
          <div className="routine-title-block">
            <span className="routine-title">School pickup</span>
            <span className="kicker">Fixed anchor</span>
          </div>

          <div className="tabular-nums">{pickupRange}</div>

          <div className="muted-text" style={{ fontSize: "0.86rem" }}>
            Fixed commitment — never moved
          </div>

          <div className="routine-actions">
            <span className="tag">
              <LockIcon />
              Locked
            </span>
          </div>
        </li>
      </ul>

      <div className="routine-footer">
        <RoutineDisclosures
          mode={mode}
          fixtureVariant={fixtureVariant}
          dayOffset={dayOffset}
          inputs={inputs}
          selectedCommuteMode={plan.commute.selectedMode}
          busOption={busOption}
          walkOption={walkOption}
          metroOption={metroOption}
          onApplyCommute={onApplyCommute}
          onToggleAvailableMode={onToggleAvailableMode}
          onUpdateInputs={onUpdateInputs}
          onSelectDemoScenario={onSelectDemoScenario}
          onChangeDayOffset={onChangeDayOffset}
        />

        <button type="button" className="btn-link" onClick={onResetPlan}>
          Reset plan
        </button>
      </div>
    </section>
  );
}
