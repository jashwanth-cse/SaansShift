"use client";

import { useState } from "react";
import { INPUT_LIMITS, MINUTES_PER_DAY } from "@/domain/constants";
import type {
  CommuteMode,
  CommuteModeEstimate,
  FixtureVariant,
  HouseholdInputs,
} from "@/domain/types";

function minutesToTimeInput(min: number): string {
  const clamped = Math.max(0, Math.min(MINUTES_PER_DAY - 1, Math.round(min)));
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

interface DraftNumberInputProps {
  id: string;
  value: number;
  min: number;
  max: number;
  step: number;
  describedBy?: string;
  integerOnly?: boolean;
  onCommit: (next: number) => void;
}

/**
 * Controlled number field keeping a transient string draft while focused so
 * clearing digits during live editing does not immediately snap back.
 */
function DraftNumberInput({
  id,
  value,
  min,
  max,
  step,
  describedBy,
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
      aria-describedby={describedBy}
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

export interface RoutineDisclosuresProps {
  mode: "fixture" | "live";
  fixtureVariant: FixtureVariant;
  dayOffset: 0 | 1;
  inputs: HouseholdInputs;
  selectedCommuteMode: CommuteMode;
  busOption?: CommuteModeEstimate;
  walkOption?: CommuteModeEstimate;
  metroOption?: CommuteModeEstimate;
  onApplyCommute: (targetMode: CommuteMode) => void;
  onToggleAvailableMode: (targetMode: Exclude<CommuteMode, "car">) => void;
  onUpdateInputs: (updater: (prev: HouseholdInputs) => HouseholdInputs) => void;
  onSelectDemoScenario: (variant: FixtureVariant) => void;
  onChangeDayOffset: (nextDay: 0 | 1) => void;
}

/**
 * Collapsible commute customization and flexible walk/caution scenario controls.
 */
export function RoutineDisclosures({
  mode,
  fixtureVariant,
  dayOffset,
  inputs,
  selectedCommuteMode,
  busOption,
  walkOption,
  metroOption,
  onApplyCommute,
  onToggleAvailableMode,
  onUpdateInputs,
  onSelectDemoScenario,
  onChangeDayOffset,
}: RoutineDisclosuresProps) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 20px" }}>
      <details className="disclosure" style={{ marginTop: 0 }}>
        <summary>Edit commute distance &amp; modes</summary>
        <div className="disclosure-body">
          <div className="form-grid">
            <div className="field">
              <label htmlFor="one-way-km">Car one-way distance (km)</label>
              <DraftNumberInput
                id="one-way-km"
                min={INPUT_LIMITS.distanceKm.min}
                max={INPUT_LIMITS.distanceKm.max}
                step={INPUT_LIMITS.distanceKm.step}
                describedBy="commute-factors-hint"
                value={inputs.oneWayKm}
                onCommit={(val) => onUpdateInputs((prev) => ({ ...prev, oneWayKm: val }))}
              />
            </div>

            <div className="field">
              <label htmlFor="car-passengers">Car occupants (incl. driver)</label>
              <DraftNumberInput
                id="car-passengers"
                min={INPUT_LIMITS.carPassengers.min}
                max={INPUT_LIMITS.carPassengers.max}
                step={INPUT_LIMITS.carPassengers.step}
                describedBy="commute-factors-hint"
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
                min={INPUT_LIMITS.distanceKm.min}
                max={INPUT_LIMITS.distanceKm.max}
                step={INPUT_LIMITS.distanceKm.step}
                describedBy="commute-factors-hint"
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
                  onClick={() => onApplyCommute(selectedCommuteMode === "walk" ? "car" : "walk")}
                >
                  {selectedCommuteMode === "walk" ? "Undo walking commute" : "Use walking commute"}
                </button>
              )}
              {metroOption?.available && (
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() => onApplyCommute(selectedCommuteMode === "metro" ? "car" : "metro")}
                >
                  {selectedCommuteMode === "metro" ? "Undo metro" : "Use metro (qualitative)"}
                </button>
              )}
            </div>
          )}

          <p
            id="commute-factors-hint"
            className="muted-text"
            style={{ margin: "8px 0 0", fontSize: "0.78rem" }}
          >
            India GHG Program operating factors (hatchback 0.130 kg CO₂/veh-km; intracity bus
            0.015161 kg CO₂/pax-km). Valid range: 0.5–200 km, 1–6 occupants. Lower CO₂ does not
            imply lower personal PM₂.₅ exposure.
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
                min={INPUT_LIMITS.walkDurationMin.min}
                max={INPUT_LIMITS.walkDurationMin.max}
                step={INPUT_LIMITS.walkDurationMin.step}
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
  );
}
