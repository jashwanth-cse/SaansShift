"use client";

import { useState } from "react";
import { formatMinRange12h, formatUtcAsIstClock, formatUtcAsIstTimestamp } from "@/domain/time";
import type { ComputedPlan } from "@/domain/types";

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

function formatShortHour12(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  if (h === 0) return "12a";
  if (h === 12) return "12p";
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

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

  const { snapshot, hourly, exposure } = plan;

  const displayPoints = hourly.slice(0, 24).filter((_, idx) => idx >= 6 && idx <= 20);
  const pointsToRender = displayPoints.length > 0 ? displayPoints : hourly.slice(0, 15);
  const maxPm = Math.max(100, ...pointsToRender.map((p) => (p.pm25 !== null ? p.pm25 : 0)));

  const baselineHour = Math.floor(exposure.baselineStartMin / 60) % 24;
  const candidateHour = exposure.candidate
    ? Math.floor(exposure.candidate.startMin / 60) % 24
    : null;

  const candidateStateLabel = exposure.applied
    ? "Applied"
    : isPreviewingWalk
      ? "Previewed"
      : "Suggested";

  return (
    <div
      id="forecast"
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

      {snapshot.mode === "unavailable" && (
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
        <div>
          <div
            role="img"
            aria-label={`Hourly modeled PM2.5 bar strip for ${snapshot.cityLabel}. Current walk ${formatMinRange12h(
              exposure.baselineStartMin,
              plan.inputs.walkDurationMin,
              dayOffset,
            )}.`}
            className="chart-strip"
            style={{
              gridTemplateColumns: `repeat(${pointsToRender.length}, minmax(0, 1fr))`,
            }}
          >
            {pointsToRender.map((pt) => {
              const istHour24 = Number(formatUtcAsIstClock(pt.timeMs).slice(0, 2));
              const isBaseline = istHour24 === baselineHour;
              const isCandidate = candidateHour !== null && istHour24 === candidateHour;
              const isMissing = pt.pm25 === null;
              const barPct =
                pt.pm25 !== null ? Math.max(10, Math.round((pt.pm25 / maxPm) * 100)) : 24;

              // Subdued neutral bars (#D6CEBF) everywhere except current and candidate hours
              let barColor = "var(--bar-neutral)";
              let barBorder = "none";
              let valueLabelColor = "var(--ink-secondary)";
              const showValue = isBaseline || isCandidate || isMissing;

              if (isBaseline) {
                const baselineElevated = pt.usAqi !== null && pt.usAqi >= 101;
                barColor = baselineElevated ? "var(--amber)" : "var(--ink-primary)";
                valueLabelColor = baselineElevated ? "var(--amber)" : "var(--ink-primary)";
              } else if (isCandidate) {
                barColor = exposure.cautionPrimaryIndoor ? "var(--amber)" : "var(--teal)";
                barBorder = isPreviewingWalk ? "1.5px dashed var(--ink-primary)" : "none";
                valueLabelColor = exposure.cautionPrimaryIndoor ? "var(--amber)" : "var(--teal)";
              } else if (isMissing) {
                barColor =
                  "repeating-linear-gradient(45deg, #ddd5c7, #ddd5c7 3px, #f6f2ea 3px, #f6f2ea 6px)";
                barBorder = "1px dashed var(--ink-secondary)";
              }

              return (
                <div
                  key={pt.timeMs}
                  className="chart-col"
                  title={`${formatShortHour12(istHour24)} IST — PM2.5: ${pt.pm25 ?? "Unknown"} µg/m³, Modelled US AQI: ${pt.usAqi ?? "Unknown"}`}
                >
                  <span
                    className="tabular-nums"
                    style={{
                      fontSize: "10px",
                      fontWeight: showValue ? 700 : 400,
                      color: valueLabelColor,
                      visibility: showValue ? "visible" : "hidden",
                    }}
                  >
                    {pt.pm25 !== null ? Math.round(pt.pm25) : "?"}
                  </span>
                  <div
                    style={{
                      width: "100%",
                      height: `${barPct * 0.72}%`,
                      background: barColor,
                      border: barBorder,
                    }}
                  />
                </div>
              );
            })}
          </div>

          <div
            className="chart-ticks"
            style={{
              gridTemplateColumns: `repeat(${pointsToRender.length}, minmax(0, 1fr))`,
            }}
          >
            {pointsToRender.map((pt, idx) => {
              const istHour24 = Number(formatUtcAsIstClock(pt.timeMs).slice(0, 2));
              const isBaseline = istHour24 === baselineHour;
              const isCandidate = candidateHour !== null && istHour24 === candidateHour;
              const showTick = isBaseline || isCandidate || idx % 2 === 0;
              return (
                <span
                  key={`t-${pt.timeMs}`}
                  className="chart-tick-label tabular-nums"
                  style={{
                    color: isCandidate
                      ? exposure.cautionPrimaryIndoor
                        ? "var(--amber)"
                        : "var(--teal)"
                      : isBaseline
                        ? "var(--amber)"
                        : "var(--ink-secondary)",
                    fontWeight: isBaseline || isCandidate ? 700 : 500,
                    visibility: showTick ? "visible" : "hidden",
                  }}
                >
                  {formatShortHour12(istHour24)}
                </span>
              );
            })}
          </div>
        </div>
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
        <div className="table-wrap">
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
              {pointsToRender.map((pt) => {
                const hh = Number(formatUtcAsIstClock(pt.timeMs).slice(0, 2));
                const role =
                  hh === baselineHour
                    ? exposure.applied
                      ? "Baseline walk"
                      : "Current walk"
                    : candidateHour !== null && hh === candidateHour
                      ? exposure.cautionPrimaryIndoor
                        ? "Lowest PM₂.₅ (caution active)"
                        : `${candidateStateLabel} walk`
                      : "—";
                return (
                  <tr key={pt.timeMs}>
                    <td className="tabular-nums">{formatShortHour12(hh)} IST</td>
                    <td className="tabular-nums">{pt.pm25 !== null ? pt.pm25 : "Unknown"}</td>
                    <td className="tabular-nums">{pt.usAqi !== null ? pt.usAqi : "Unknown"}</td>
                    <td>{role}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
