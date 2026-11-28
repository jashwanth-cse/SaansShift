"use client";

import { useState } from "react";
import { formatProxyIntOrDec, formatRounded } from "@/domain/planner";
import type {
  CommuteMode,
  CommuteModeEstimate,
  ComputedPlan,
  FixtureVariant,
  HouseholdInputs,
} from "@/domain/types";

function minutesToTimeInput(min: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.round(min)));
  const hh = String(Math.floor(clamped / 60)).padStart(2, "0");
  const mm = String(clamped % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function timeInputToMinutes(val: string, fallback: number): number {
  const parts = val.split(":");
  if (parts.length !== 2) return fallback;
  const hh = Number(parts[0]);
  const mm = Number(parts[1]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    return fallback;
  }
  return hh * 60 + mm;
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

interface DraftNumberInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  integerOnly?: boolean;
  onCommit: (next: number) => void;
}

/**
 * Controlled number field that keeps a transient string draft while focused so
 * clearing digits during live editing does not immediately snap back.
 */
function DraftNumberInput({
  id,
  value,
  min,
  max,
  step,
  integerOnly = false,
  onCommit,
}: DraftNumberInputProps) {
  const [editingText, setEditingText] = useState<string | null>(null);

  return (
    <input
      id={id}
      type="number"
      min={min}
      max={max}
      step={step}
      value={editingText ?? String(value)}
      onFocus={() => setEditingText(String(value))}
      onBlur={() => setEditingText(null)}
      onChange={(e) => {
        const nextText = e.target.value;
        setEditingText(nextText);
        if (nextText.trim() === "") return;
        const parsed = Number(nextText);
        const normalized = integerOnly ? Math.round(parsed) : parsed;
        if (
          Number.isFinite(normalized) &&
          (!integerOnly || Number.isInteger(normalized)) &&
          normalized >= min &&
          normalized <= max
        ) {
          onCommit(normalized);
        }
      }}
    />
  );
}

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

export function RoutineLedger({
  plan,
  mode,
  fixtureVariant,
  dayOffset,
  inputs,
  baselineWalkRange,
  candidateWalkRange,
  pickupRange,
  hasEligibleWalkShift,
  effectivePreviewingWalk,
  suggestedCommuteOption,
  effectivePreviewingCommute,
  busOption,
  walkOption,
  metroOption,
  extraClassName = "",
  onPreviewWalk,
  onDismissWalkPreview,
  onApplyWalk,
  onUndoWalk,
  onPreviewCommute,
  onDismissCommutePreview,
  onApplyCommute,
  onUndoCommute,
  onToggleAvailableMode,
  onUpdateInputs,
  onSelectDemoScenario,
  onChangeDayOffset,
  onResetPlan,
}: RoutineLedgerProps) {
  const { exposure, commute } = plan;

  return (
    <section
      id="routine"
      className={`routine-section ${extraClassName}`}
      aria-labelledby="routine-heading"
    >
      <div className="routine-header">
        <h2 id="routine-heading" className="editorial-h2">
          {dayOffset === 1 ? "Tomorrow's routine" : "Today's routine"}
        </h2>
        <span className="kicker">3 scheduled blocks</span>
      </div>

      <ul className="routine-rows" data-testid="routine-timeline">
        {/* Row 1: Outdoor walk */}
        <li
          className={`routine-row ${
            effectivePreviewingWalk || exposure.applied ? "routine-row-changed" : ""
          }`}
          data-testid="timeline-walk-row"
        >
          <div className="routine-title-block">
            <span className="routine-title">Outdoor walk</span>
            <span
              className="kicker"
              style={{
                color:
                  exposure.applied || effectivePreviewingWalk
                    ? "var(--teal)"
                    : exposure.cautionPrimaryIndoor
                      ? "var(--amber)"
                      : "var(--ink-secondary)",
              }}
            >
              {exposure.applied
                ? "Applied"
                : effectivePreviewingWalk
                  ? "Previewed"
                  : hasEligibleWalkShift
                    ? "Shift suggested"
                    : exposure.cautionPrimaryIndoor
                      ? "Caution"
                      : "Current"}
            </span>
          </div>

          <div className="tabular-nums">
            {effectivePreviewingWalk || exposure.applied ? (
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
            {effectivePreviewingWalk || exposure.applied ? (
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
                <button type="button" className="btn btn-secondary-teal btn-small" onClick={onPreviewWalk}>
                  Preview change
                </button>
              ))}
          </div>
        </li>

        {/* Row 2: Commute */}
        <li
          className={`routine-row ${
            effectivePreviewingCommute || commute.applied ? "routine-row-changed" : ""
          }`}
          data-testid="timeline-commute-row"
        >
          <div className="routine-title-block">
            <span className="routine-title">Commute</span>
            <span
              className="kicker"
              style={{
                color:
                  commute.applied || effectivePreviewingCommute
                    ? "var(--teal)"
                    : "var(--ink-secondary)",
              }}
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

          <div>
            {commute.applied ? (
              <span>
                <span className="muted-text">Petrol hatchback</span> →{" "}
                <strong style={{ color: "var(--teal)" }}>{commute.selectedEstimate.label}</strong>
              </span>
            ) : effectivePreviewingCommute && suggestedCommuteOption ? (
              <span>
                <span className="muted-text">Petrol hatchback</span> →{" "}
                <strong style={{ color: "var(--teal)" }}>{suggestedCommuteOption.label}</strong>
              </span>
            ) : (
              <span>
                Petrol hatchback ·{" "}
                <span className="muted-text">
                  {inputs.oneWayKm} km ({inputs.carPassengers}{" "}
                  {inputs.carPassengers === 1 ? "occupant" : "occupants"})
                </span>
              </span>
            )}
          </div>

          <div className="tabular-nums" style={{ fontSize: "0.88rem" }}>
            {commute.applied ? (
              commute.selectedEstimate.roundTripKgCo2 !== null && commute.deltaKgCo2 !== null ? (
                <>
                  <strong>
                    {formatRounded(commute.baselineKgCo2, 2)} →{" "}
                    {formatRounded(commute.selectedEstimate.roundTripKgCo2, 2)} kg CO₂
                  </strong>{" "}
                  <span className="muted-text">
                    ({commute.deltaKgCo2 >= 0
                      ? `${formatRounded(commute.deltaKgCo2, 2)} kg lower`
                      : `${formatRounded(Math.abs(commute.deltaKgCo2), 2)} kg higher`}{" "}
                    · Current plan)
                  </span>
                </>
              ) : (
                <span>{commute.selectedEstimate.qualitativeNote}</span>
              )
            ) : effectivePreviewingCommute && suggestedCommuteOption ? (
              suggestedCommuteOption.roundTripKgCo2 !== null ? (
                <>
                  <strong>
                    {formatRounded(commute.baselineKgCo2, 2)} →{" "}
                    {formatRounded(suggestedCommuteOption.roundTripKgCo2, 2)} kg CO₂
                  </strong>{" "}
                  <span className="muted-text">
                    ({formatRounded(
                      commute.baselineKgCo2 - suggestedCommuteOption.roundTripKgCo2,
                      2,
                    )}{" "}
                    kg lower · Previewed)
                  </span>
                </>
              ) : (
                <span>{suggestedCommuteOption.qualitativeNote}</span>
              )
            ) : suggestedCommuteOption && suggestedCommuteOption.roundTripKgCo2 !== null ? (
              <span>
                <strong>
                  {formatRounded(commute.baselineKgCo2, 2)} →{" "}
                  {formatRounded(suggestedCommuteOption.roundTripKgCo2, 2)} kg CO₂
                </strong>{" "}
                <span className="muted-text">
                  ({formatRounded(
                    commute.baselineKgCo2 - suggestedCommuteOption.roundTripKgCo2,
                    2,
                  )}{" "}
                  kg lower via {suggestedCommuteOption.label.toLowerCase()})
                </span>
              </span>
            ) : (
              <span>{formatRounded(commute.baselineKgCo2, 2)} kg CO₂</span>
            )}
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

        {/* Row 3: Locked School Pickup */}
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
        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px" }}>
          <details className="disclosure" style={{ marginTop: 0 }}>
            <summary>Edit commute distance &amp; modes</summary>
            <div className="disclosure-body">
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="one-way-km">Car one-way distance (km)</label>
                  <DraftNumberInput
                    id="one-way-km"
                    min={0.5}
                    max={200}
                    step={0.5}
                    value={inputs.oneWayKm}
                    onCommit={(val) => onUpdateInputs((prev) => ({ ...prev, oneWayKm: val }))}
                  />
                </div>

                <div className="field">
                  <label htmlFor="car-passengers">Car occupants (incl. driver)</label>
                  <DraftNumberInput
                    id="car-passengers"
                    min={1}
                    max={6}
                    step={1}
                    integerOnly
                    value={inputs.carPassengers}
                    onCommit={(val) => onUpdateInputs((prev) => ({ ...prev, carPassengers: val }))}
                  />
                </div>

                <div className="field">
                  <label htmlFor="bus-one-way-km">
                    Bus one-way km {inputs.busOneWayKm === null ? "(assumed = car)" : "(custom)"}
                  </label>
                  <DraftNumberInput
                    id="bus-one-way-km"
                    min={0.5}
                    max={200}
                    step={0.5}
                    value={inputs.busOneWayKm ?? inputs.oneWayKm}
                    onCommit={(val) => onUpdateInputs((prev) => ({ ...prev, busOneWayKm: val }))}
                  />
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "6px 16px",
                  marginTop: 10,
                  alignItems: "center",
                }}
              >
                <span className="kicker">Available modes:</span>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={inputs.availableModes.includes("bus")}
                    onChange={() => onToggleAvailableMode("bus")}
                  />
                  Intracity bus
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={inputs.availableModes.includes("walk")}
                    onChange={() => onToggleAvailableMode("walk")}
                  />
                  Walking (0 kg CO₂)
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={inputs.availableModes.includes("metro")}
                    onChange={() => onToggleAvailableMode("metro")}
                  />
                  Metro / rail (qualitative)
                </label>
              </div>

              {((walkOption && walkOption.available) ||
                (metroOption && metroOption.available) ||
                (busOption && busOption.available)) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {walkOption?.available && (
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() =>
                        onApplyCommute(commute.selectedMode === "walk" ? "car" : "walk")
                      }
                    >
                      {commute.selectedMode === "walk"
                        ? "Undo walking commute"
                        : "Use walking commute"}
                    </button>
                  )}
                  {metroOption?.available && (
                    <button
                      type="button"
                      className="btn btn-small"
                      onClick={() =>
                        onApplyCommute(commute.selectedMode === "metro" ? "car" : "metro")
                      }
                    >
                      {commute.selectedMode === "metro" ? "Undo metro" : "Use metro (qualitative)"}
                    </button>
                  )}
                </div>
              )}

              <p className="muted-text" style={{ margin: "8px 0 0", fontSize: "0.78rem" }}>
                India GHG Program operating factors (hatchback 0.130 kg CO₂/veh-km; intracity bus
                0.015161 kg CO₂/pax-km). Lower CO₂ does not imply lower personal PM₂.₅ exposure.
              </p>
            </div>
          </details>

          <details className="disclosure" style={{ marginTop: 0 }}>
            <summary>Customize walk hours, caution &amp; scenarios</summary>
            <div className="disclosure-body">
              <div className="form-grid">
                {mode === "fixture" && (
                  <div className="field">
                    <label htmlFor="demo-scenario-select">Demo air scenario</label>
                    <select
                      id="demo-scenario-select"
                      value={fixtureVariant}
                      onChange={(e) => onSelectDemoScenario(e.target.value as FixtureVariant)}
                    >
                      <option value="oracle">Typical Delhi winter smog</option>
                      <option value="high_aqi">All-day elevated AQI</option>
                      <option value="missing_hour">Missing midday reading</option>
                    </select>
                  </div>
                )}

                {mode === "live" && (
                  <div className="field">
                    <label htmlFor="planning-day-select">Planning day</label>
                    <select
                      id="planning-day-select"
                      value={dayOffset}
                      onChange={(e) => onChangeDayOffset(Number(e.target.value) as 0 | 1)}
                    >
                      <option value={0}>Today (IST)</option>
                      <option value={1}>Tomorrow (IST)</option>
                    </select>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="caution-profile">Caution level</label>
                  <select
                    id="caution-profile"
                    value={inputs.preference}
                    onChange={(e) =>
                      onUpdateInputs((prev) => ({
                        ...prev,
                        preference: e.target.value as HouseholdInputs["preference"],
                      }))
                    }
                  >
                    <option value="general">General (indoor at US AQI ≥ 101)</option>
                    <option value="extra_caution">Extra caution (indoor at US AQI &gt; 50)</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="walk-start">Baseline walk start</label>
                  <input
                    id="walk-start"
                    type="time"
                    value={minutesToTimeInput(inputs.walkStartMin)}
                    onChange={(e) => {
                      const nextMin = timeInputToMinutes(e.target.value, inputs.walkStartMin);
                      onUpdateInputs((prev) => ({ ...prev, walkStartMin: nextMin }));
                    }}
                  />
                </div>

                <div className="field">
                  <label htmlFor="walk-duration">Walk duration (min)</label>
                  <DraftNumberInput
                    id="walk-duration"
                    min={15}
                    max={180}
                    step={15}
                    integerOnly
                    value={inputs.walkDurationMin}
                    onCommit={(val) => onUpdateInputs((prev) => ({ ...prev, walkDurationMin: val }))}
                  />
                </div>

                <div className="field">
                  <label htmlFor="window-start">Flexible window start</label>
                  <input
                    id="window-start"
                    type="time"
                    value={minutesToTimeInput(inputs.walkWindowStartMin)}
                    onChange={(e) => {
                      const nextMin = timeInputToMinutes(e.target.value, inputs.walkWindowStartMin);
                      onUpdateInputs((prev) => ({ ...prev, walkWindowStartMin: nextMin }));
                    }}
                  />
                </div>

                <div className="field">
                  <label htmlFor="window-end">Flexible window end</label>
                  <input
                    id="window-end"
                    type="time"
                    value={minutesToTimeInput(inputs.walkWindowEndMin)}
                    onChange={(e) => {
                      const nextMin = timeInputToMinutes(e.target.value, inputs.walkWindowEndMin);
                      onUpdateInputs((prev) => ({ ...prev, walkWindowEndMin: nextMin }));
                    }}
                  />
                </div>
              </div>
            </div>
          </details>
        </div>

        <button type="button" className="btn-link" onClick={onResetPlan}>
          Reset plan
        </button>
      </div>
    </section>
  );
}
