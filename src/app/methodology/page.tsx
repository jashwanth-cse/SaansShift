import Link from "next/link";
import { SOURCES } from "@/data/sources";

/** Render the static Methodology & Sources documentation page. */
export default function MethodologyPage() {
  return (
    <main className="broadsheet-shell" id="methodology-main">
      <a href="#methodology-sections" className="skip-link">
        Skip to methodology content
      </a>
      <header className="app-bar">
        <div className="app-brand-wrap">
          <h1 className="app-brand">
            <span>SaansShift</span>
            <span className="brand-dot" aria-hidden="true" />
          </h1>
          <span className="brand-edition">Methodology &amp; Sources</span>
        </div>

        <div className="app-bar-controls">
          <Link href="/" className="btn btn-primary btn-small">
            Back to planner
          </Link>
        </div>
      </header>

      <div id="methodology-sections" style={{ display: "grid", gap: 28, marginTop: 24 }}>
        <section className="hairline-box" style={{ padding: "20px 24px" }}>
          <span className="kicker">01 · Exposure Timing</span>
          <h2 className="editorial-h2" style={{ margin: "6px 0 10px" }}>
            Outdoor Exposure Proxy (µg·h/m³)
          </h2>
          <p style={{ margin: "0 0 10px" }}>
            For any outdoor activity interval, SaansShift calculates a modeled ambient
            concentration-time proxy:
          </p>
          <p className="tabular-nums" style={{ margin: "0 0 10px" }}>
            <strong>PM₂.₅-time proxy = Σ(hourly modeled PM₂.₅ × hours of overlap)</strong>
          </p>
          <p className="muted-text" style={{ margin: "0 0 12px" }}>
            Each hourly point is mapped in UTC and displayed in Asia/Kolkata (IST). Partial hours
            and midnight crossings clip cleanly to exact overlap hours. Missing or null hours stay{" "}
            <strong>Unknown</strong> and are never treated as zero. This metric is a relative
            ambient timing proxy — not an inhaled dose or clinical risk score.
          </p>
          <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 6 }}>
            <li>
              <strong>Candidate filter:</strong> Evaluates 30-minute start increments inside your
              flexible window, excluding fixed events (such as school pickup) and past hours, and
              only proposes a shift when at least <strong>15%</strong> and <strong>5 µg/m³</strong>{" "}
              time-weighted average improvement exist.
            </li>
            <li>
              <strong>Caution guard:</strong> When overlapping modeled US AQI is missing or{" "}
              <strong>≥ 101</strong> (or <strong>&gt; 50</strong> under Extra Caution), indoor or
              postponed alternatives stay primary while lower-PM₂.₅ hours are shown as evidence
              only.
            </li>
          </ul>
        </section>

        <section className="hairline-box" style={{ padding: "20px 24px" }}>
          <span className="kicker">02 · Travel Emissions</span>
          <h2 className="editorial-h2" style={{ margin: "6px 0 10px" }}>
            Commute Direct Operating CO₂ (kg CO₂ / traveler)
          </h2>
          <p style={{ margin: "0 0 10px" }}>
            Round-trip direct tailpipe CO₂ per traveler uses illustrative operating factors from the
            India GHG Program Road Transport Technical Paper (summary tables):
          </p>
          <ul style={{ margin: "0 0 12px", paddingLeft: 20, display: "grid", gap: 6 }}>
            <li className="tabular-nums">
              <strong>Petrol hatchback (&lt;1,400 cc):</strong> 2 × one-way km × 0.130 kg
              CO₂/vehicle-km ÷ car occupants (including driver)
            </li>
            <li className="tabular-nums">
              <strong>Intracity bus (excludes BRTS &amp; intercity):</strong> 2 × bus one-way km ×
              0.015161 kg CO₂/passenger-km
            </li>
          </ul>
          <p className="muted-text" style={{ margin: 0 }}>
            Bus distance defaults to your car one-way distance (explicitly labeled) and can be
            edited independently. Lower trip CO₂ does not imply lower personal pollutant exposure.
          </p>
        </section>

        <section className="hairline-box" style={{ padding: "20px 24px" }}>
          <span className="kicker">03 · Model Provenance &amp; Grounding</span>
          <h2 className="editorial-h2" style={{ margin: "6px 0 10px" }}>
            Model Resolution, CPCB AQI, and Gemini Boundaries
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
            <li>
              <strong>CAMS Global (~45 km):</strong> Live forecasts come from Open-Meteo using{" "}
              <code>domains=cams_global</code>. Values represent regional ~45 km model grids, not
              street corners, neighborhoods, or indoor concentrations.
            </li>
            <li>
              <strong>Modelled US AQI vs. CPCB NAQI:</strong> Provider US AQI is always labeled{" "}
              <em>Modelled US AQI</em> and never relabeled as India&apos;s official CPCB National
              AQI, which uses distinct breakpoints and averaging windows. Official local advisories
              always take precedence.
            </li>
            <li>
              <strong>Constrained Gemini brief:</strong> When enabled, Gemini receives only a
              bounded fact bundle (allowed action IDs, scoped evidence IDs, fixed constraints). All
              numbers, times, cautions, and citations come from deterministic TypeScript code;
              invalid or unavailable model responses trigger a clearly labeled Rules-based brief.
            </li>
          </ul>
        </section>

        <section className="hairline-box" style={{ padding: "20px 24px" }}>
          <span className="kicker">04 · Attribution</span>
          <h2 className="editorial-h2" style={{ margin: "6px 0 12px" }}>
            Reference Sources
          </h2>
          <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 14 }}>
            {Object.values(SOURCES).map((src) => (
              <li
                key={src.id}
                style={{
                  paddingBottom: 12,
                  borderBottom: "1px solid var(--hairline)",
                  display: "grid",
                  gap: 4,
                }}
              >
                <div>
                  <strong>{src.title}</strong> —{" "}
                  <span className="muted-text">{src.organization}</span>
                </div>
                <div className="muted-text" style={{ fontSize: "0.88rem" }}>
                  {src.scopeNote}
                </div>
                <div style={{ fontSize: "0.86rem", overflowWrap: "anywhere" }}>
                  <a href={src.url} target="_blank" rel="noopener noreferrer">
                    {src.url}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <footer className="colophon">
        <span>
          Modeled ambient proxy only — not a medical or indoor sensor reading. Check official CPCB
          advisories.
        </span>
        <Link href="/">Return to planner</Link>
      </footer>
    </main>
  );
}
