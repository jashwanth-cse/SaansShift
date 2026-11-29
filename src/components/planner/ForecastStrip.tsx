"use client";

import { useState } from "react";
import { US_AQI_GENERAL_CAUTION } from "@/domain/constants";
import { formatMinRange12h, formatUtcAsIstTimestamp } from "@/domain/time";
import { buildForecastRows } from "@/components/planner/forecast-view";
import type { ComputedPlan } from "@/domain/types";

type ForecastChartRow = ReturnType<typeof buildForecastRows>[number];

interface ForecastStripProps {
  plan: ComputedPlan;
  dayOffset: 0 | 1;
  isPreviewingWalk: boolean;
  isLoading: boolean;
  forceShowTable?: boolean;
  extraClassName?: string;
  onSwitchToDemo: () => void;
  onRetryLive: () => void;
}

function getBarVisualStyle(
  point: ForecastChartRow,
  maxPm: number,
  isPreviewingWalk: boolean,
  cautionPrimaryIndoor: boolean,
) {
  const isMissing = point.pm25 === null;
  const barPct = point.pm25 !== null ? Math.max(10, Math.round((point.pm25 / maxPm) * 100)) : 24;
  let barColor = "var(--bar-neutral)";
  let barBorder = "none";
  let valueLabelColor = "var(--ink-secondary)";

  if (point.isBaseline) {
    const elevated = point.usAqi !== null && point.usAqi >= US_AQI_GENERAL_CAUTION;
    barColor = elevated ? "var(--amber)" : "var(--ink-primary)";
    valueLabelColor = elevated ? "var(--amber)" : "var(--ink-primary)";
  } else if (point.isCandidate) {
    barColor = cautionPrimaryIndoor ? "var(--amber)" : "var(--teal)";
    barBorder = isPreviewingWalk ? "1.5px dashed var(--ink-primary)" : "none";
    valueLabelColor = cautionPrimaryIndoor ? "var(--amber)" : "var(--teal)";
  } else if (isMissing) {
    barColor = "repeating-linear-gradient(45deg, #ddd5c7, #ddd5c7 3px, #f6f2ea 3px, #f6f2ea 6px)";
    barBorder = "1px dashed var(--ink-secondary)";
  }

  return {
    barPct,
    barColor,
    barBorder,
    valueLabelColor,
    showValue: point.isBaseline || point.isCandidate || isMissing,
  };
}

function resolvePointRole(
  pt: ForecastChartRow,
  applied: boolean,
  cautionPrimaryIndoor: boolean,
  candidateStateLabel: string,
): string {
  if (pt.isBaseline) return applied ? "Baseline walk" : "Current walk";
  if (pt.isCandidate) {
    return cautionPrimaryIndoor ? "Lowest PM₂.₅ (caution active)" : `${candidateStateLabel} walk`;
  }
  return "—";
}

function ForecastChartStrip({
  points,
  plan,
  dayOffset,
  maxPm,
  isPreviewingWalk,
}: {
  points: ForecastChartRow[];
  plan: ComputedPlan;
  dayOffset: 0 | 1;
  maxPm: number;
  isPreviewingWalk: boolean;
}) {
  const { snapshot, exposure } = plan;

  return (
    <div>
      <div
        role="img"
        aria-label={`Hourly modeled PM2.5 bar strip for ${snapshot.cityLabel}. Current walk ${formatMinRange12h(
          exposure.baselineStartMin,
          plan.inputs.walkDurationMin,
          dayOffset,
        )}.`}
        className="chart-strip"
        style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
      >
        {points.map((pt) => {
          const style = getBarVisualStyle(
            pt,
            maxPm,
            isPreviewingWalk,
            exposure.cautionPrimaryIndoor,
          );
          return (
            <div
              key={pt.timeMs}
              className="chart-col"
              title={`${formatUtcAsIstTimestamp(pt.timeMs)} — PM2.5: ${pt.pm25 ?? "Unknown"} µg/m³, Modelled US AQI: ${pt.usAqi ?? "Unknown"}`}
            >
              <span
                className="tabular-nums"
                style={{
                  fontSize: "10px",
                  fontWeight: style.showValue ? 700 : 400,
                  color: style.valueLabelColor,
                  visibility: style.showValue ? "visible" : "hidden",
                }}
              >
                {pt.pm25 !== null ? Math.round(pt.pm25) : "?"}
              </span>
              <div
                style={{
                  width: "100%",
                  height: `${style.barPct * 0.72}%`,
                  background: style.barColor,
                  border: style.barBorder,
                }}
              />
            </div>
          );
        })}
      </div>

      <div
        className="chart-ticks"
        style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
      >
        {points.map((pt, idx) => {
          const showTick = pt.isBaseline || pt.isCandidate || idx % 2 === 0;
          const color = pt.isCandidate
            ? exposure.cautionPrimaryIndoor
              ? "var(--amber)"
              : "var(--teal)"
            : pt.isBaseline
              ? "var(--amber)"
              : "var(--ink-secondary)";
          return (
            <span
              key={`t-${pt.timeMs}`}
              className="chart-tick-label tabular-nums"
              style={{
                color,
                fontWeight: pt.isBaseline || pt.isCandidate ? 700 : 500,
                visibility: showTick ? "visible" : "hidden",
              }}
            >
              {pt.label}
            </span>
          );
        })}
      </div>
    </div>
  );
}

function ForecastHourlyTable({
  points,
  applied,
  cautionPrimaryIndoor,
  candidateStateLabel,
}: {
  points: ForecastChartRow[];
  applied: boolean;
  cautionPrimaryIndoor: boolean;
  candidateStateLabel: string;
}) {
  return (
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Hourly forecast table">
      <table className="data-table">
        <caption className="sr-only">
          Hourly modeled PM2.5 and modeled US AQI in Asia/Kolkata
        </caption>
        <thead>
          <tr>
            <th scope="col">Hour (IST)</th>
            <th scope="col">
              Modeled PM₂.₅ <span style={{ textTransform: "none" }}>(µg/m³)</span>
            </th>
            <th scope="col">Modelled US AQI</th>
            <th scope="col">Role</th>
          </tr>
        </thead>
        <tbody>
          {points.map((pt) => (
            <tr key={pt.timeMs}>
              <td className="tabular-nums">{formatUtcAsIstTimestamp(pt.timeMs)}</td>
              <td className="tabular-nums">{pt.pm25 !== null ? pt.pm25 : "Unknown"}</td>
              <td className="tabular-nums">{pt.usAqi !== null ? pt.usAqi : "Unknown"}</td>
              <td>{resolvePointRole(pt, applied, cautionPrimaryIndoor, candidateStateLabel)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Render forecast provenance, an hourly chart, and an equivalent accessible data table. */
export function ForecastStrip({
  plan,
  dayOffset,
  isPreviewingWalk,
  isLoading,
  forceShowTable = false,
  extraClassName = "",
  onSwitchToDemo,
  onRetryLive,
}: ForecastStripProps) {
  const [showTable, setShowTable] = useState(false);
  const tableVisible = forceShowTable || showTable;

  const { snapshot, exposure } = plan;
  const pointsToRender = buildForecastRows(plan, dayOffset);
  const maxPm = Math.max(100, ...pointsToRender.map((p) => (p.pm25 !== null ? p.pm25 : 0)));
  const candidateStateLabel = exposure.applied
    ? "Applied"
    : isPreviewingWalk
      ? "Previewed"
      : "Suggested";

  return (
    <div
      id="forecast"
      tabIndex={-1}
      className={`hero-right ${extraClassName}`.trim()}
      aria-labelledby="forecast-heading"
      data-testid="forecast-panel"
    >
      <div>
        <div className="forecast-header">
          <h2
            id="forecast-heading"
            className="kicker"
            style={{ margin: 0, color: "var(--ink-primary)" }}
          >
            Hourly PM₂.₅ forecast <span style={{ textTransform: "none" }}>(µg/m³)</span>
          </h2>
          {pointsToRender.length > 0 && !forceShowTable && (
            <button
              type="button"
              className="btn-link"
              aria-expanded={tableVisible}
              onClick={() => setShowTable((prev) => !prev)}
              style={{ fontSize: "0.78rem" }}
            >
              {tableVisible ? "Hide table" : "Hourly table →"}
            </button>
          )}
        </div>

        <p className="muted-text" style={{ margin: "4px 0 0", fontSize: "0.78rem" }}>
          {snapshot.mode === "fixture"
            ? "Synthetic Delhi winter profile"
            : `${snapshot.cityLabel} · ${snapshot.provider}`}
        </p>
      </div>

      {isLoading && (
        <div role="status" className="alert-inline">
          Loading live forecast for {snapshot.cityLabel}…
        </div>
      )}

      {snapshot.mode === "unavailable" && !isLoading && (
        <div
          role="alert"
          className="alert-inline alert-inline-danger"
          data-testid="unavailable-banner"
        >
          <p style={{ margin: "0 0 8px" }}>
            <strong>Forecast unavailable:</strong>{" "}
            {snapshot.reason ?? "Could not reach Open-Meteo CAMS forecast."}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-small" onClick={onSwitchToDemo}>
              Open Delhi demo
            </button>
            <button type="button" className="btn btn-small" onClick={onRetryLive}>
              Retry
            </button>
          </div>
        </div>
      )}

      {snapshot.mode === "stale" && (
        <div role="status" className="alert-inline alert-inline-amber">
          <strong>Stale forecast:</strong> {snapshot.reason}
        </div>
      )}

      {pointsToRender.length > 0 && (
        <ForecastChartStrip
          points={pointsToRender}
          plan={plan}
          dayOffset={dayOffset}
          maxPm={maxPm}
          isPreviewingWalk={isPreviewingWalk}
        />
      )}

      <div className="forecast-foot tabular-nums">
        <span>
          {exposure.applied ? "Baseline" : "Now"}:{" "}
          <strong style={{ color: "var(--amber)" }}>
            {exposure.baselineTwa !== null
              ? `${Math.round(exposure.baselineTwa)} µg/m³`
              : "Unknown"}
          </strong>
          {exposure.candidate && (
            <>
              {" · "}
              {exposure.cautionPrimaryIndoor ? "Lowest hour" : candidateStateLabel}:{" "}
              <strong
                style={{ color: exposure.cautionPrimaryIndoor ? "var(--amber)" : "var(--teal)" }}
              >
                {Math.round(exposure.candidate.twaUgM3)} µg/m³
              </strong>
            </>
          )}
        </span>
        <span>Clock: {formatUtcAsIstTimestamp(snapshot.referenceNowMs)}</span>
      </div>

      {tableVisible && pointsToRender.length > 0 && (
        <ForecastHourlyTable
          points={pointsToRender}
          applied={exposure.applied}
          cautionPrimaryIndoor={exposure.cautionPrimaryIndoor}
          candidateStateLabel={candidateStateLabel}
        />
      )}

      <details className="disclosure" style={{ marginTop: 0 }}>
        <summary>Source &amp; methodology details</summary>
        <div className="disclosure-body" style={{ fontSize: "0.82rem" }}>
          <p style={{ margin: "0 0 6px" }}>
            <strong>Timing proxy:</strong> Σ(hourly modeled PM₂.₅ × overlap hours). Compares modeled
            ambient exposure across hours; not an indoor sensor or health-risk score. Missing hours
            stay Unknown.
          </p>
          <p style={{ margin: 0 }}>
            <strong>Attribution:</strong> {snapshot.resolution}. Fetched:{" "}
            {formatUtcAsIstTimestamp(snapshot.fetchedAtMs)}. Modelled US AQI is distinct from{" "}
            <a
              href="https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D"
              target="_blank"
              rel="noopener noreferrer"
            >
              CPCB NAQI
            </a>{" "}
            and{" "}
            <a
              href="https://open-meteo.com/en/docs/air-quality-api"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open-Meteo API
            </a>
            .
          </p>
        </div>
      </details>
    </div>
  );
}
