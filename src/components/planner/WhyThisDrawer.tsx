"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { SOURCES } from "@/data/sources";
import type { ComputedPlan, EvidenceId } from "@/domain/types";

interface WhyThisDrawerProps {
  open: boolean;
  onClose: () => void;
  plan: ComputedPlan;
}

/**
 * Accessible slide-over dialog showing verified fact bundle entries,
 * exposure/CO2 formulas, and primary data-source links. Supports Escape key
 * and backdrop clicks for full keyboard/pointer usability.
 */
export function WhyThisDrawer({ open, onClose, plan }: WhyThisDrawerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open]);

  const factEntries = Object.entries(plan.factBundle.factsById) as Array<[EvidenceId, string]>;

  return (
    <dialog
      ref={dialogRef}
      className="drawer-backdrop"
      aria-labelledby="why-this-title"
      onCancel={onClose}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = event.currentTarget.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], [tabindex="0"]',
        );
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="drawer-panel">
        <div className="drawer-header">
          <h2 id="why-this-title" className="editorial-h2">
            Why this plan? — Evidence, formulas &amp; sources
          </h2>
          <button type="button" className="btn btn-small" onClick={onClose} autoFocus>
            Close
          </button>
        </div>

        <p className="muted-text">
          Every number, time window, and caution below comes from deterministic TypeScript domain
          rules. When Gemini runs, it receives only this bounded fact bundle and cannot invent
          metrics or medical advice.
        </p>

        <h3 style={{ fontSize: "0.95rem", marginTop: 16, marginBottom: 6 }}>
          Verified fact bundle ({plan.snapshot.cityLabel} · {plan.snapshot.mode})
        </h3>
        <ul className="drawer-list">
          {factEntries.map(([id, text]) => (
            <li key={id} className="drawer-list-item">
              <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--teal)" }}>{id}</div>
              <div style={{ fontSize: "0.86rem" }}>{text}</div>
            </li>
          ))}
        </ul>

        <h3 style={{ fontSize: "0.95rem", marginTop: 16, marginBottom: 6 }}>
          Formulas &amp; model boundaries
        </h3>
        <ul className="drawer-list">
          <li className="drawer-list-item">
            <strong>PM₂.₅-time proxy (µg·h/m³):</strong>{" "}
            <span className="tabular-nums">Σ(hourly modeled PM₂.₅ × hours of overlap)</span>.
            Requires complete hourly coverage; missing hours remain Unknown.
          </li>
          <li className="drawer-list-item">
            <strong>Commute CO₂ (kg CO₂ / traveler / round trip):</strong>{" "}
            <span className="tabular-nums">
              Car = 2 × km × 0.130 ÷ occupants; Bus = 2 × bus_km × 0.015161
            </span>
            . Illustrative India GHG Program operating factors only.
          </li>
          <li className="drawer-list-item">
            <strong>Resolution &amp; AQI standard:</strong> CAMS Global (~45 km grid) via
            Open-Meteo. Modeled US AQI guards are separate from India&apos;s official CPCB NAQI.
          </li>
        </ul>

        <h3 style={{ fontSize: "0.95rem", marginTop: 16, marginBottom: 6 }}>Primary sources</h3>
        <ul className="drawer-list">
          {Object.values(SOURCES).map((src) => (
            <li key={src.id} className="drawer-list-item">
              <div style={{ fontWeight: 600, fontSize: "0.86rem" }}>{src.title}</div>
              <div className="muted-text" style={{ fontSize: "0.8rem" }}>
                {src.scopeNote}
              </div>
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ fontSize: "0.8rem" }}
              >
                Open source
              </a>
            </li>
          ))}
        </ul>

        <div style={{ marginTop: 16, display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Link href="/methodology" className="btn btn-secondary-teal">
            Open full methodology page
          </Link>
          <button type="button" className="btn" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
