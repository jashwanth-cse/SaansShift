# SaansShift — Technical Write-Up

## 1. Household Decision Conflict

Most consumer air-quality dashboards display a single city-wide AQI figure and leave families to figure out what is actually changeable. On a severe winter smog day, a parent cannot cancel school pickup (`13:30–14:00 IST`), yet they may be able to shift a flexible 30-minute walk (`08:00–08:30 IST`), swap a solo petrol hatchback commute for an intracity bus, and adjust indoor cooking smoke management.

SaansShift models this as a **constraint-aware before/after workspace**:

- The **Baseline** schedule and metrics remain immutable.
- Fixed events (`fixed: true`) are hard constraints excluded from candidate time searches.
- Each optional change (walk shift, commute mode switch, indoor exhaust/source control) can be previewed, applied, and undone independently without mutating other levers.

## 2. Deterministic Metrics & Scientific Boundaries

1. **Outdoor activity proxy (`µg·h/m³`):**
   $$\text{PM}_{2.5}\text{-time proxy} = \sum_{h} \text{PM}_{2.5}(h) \times \text{overlapHours}(h)$$
   Intervals are mapped in UTC epoch milliseconds and formatted in `Asia/Kolkata`. Partial hours and midnight crossings clip cleanly; `0 µg/m³` is preserved as `0`, while missing or `null` hours return `Unknown` and disqualify incomplete intervals. Candidate windows are scanned in 30-minute increments within the user's flexible window, sorted by proxy ascending → smallest absolute time shift → earliest start, and filtered for at least **15%** and **5 µg/m³** time-weighted average difference. Conservative US AQI guards (`≥ 101` general, `> 50` extra caution, or missing AQI) keep indoor/postpone primary while showing lower-PM₂.₅ hours as evidence only.
2. **Commute direct operating CO₂ (`kg CO₂ / traveler / round trip`):**
   Uses India GHG Program Road Transport Technical Paper summary factors:
   - Petrol hatchback (`<1,400 cc`): `2 × oneWayKm × 0.130 / carPassengers`
   - Intracity bus (excludes BRTS/intercity): `2 × busOneWayKm × 0.015161`
     Full floating-point precision is retained until display rounding (`2.08 → 0.24 kg CO₂`, `1.84 kg` lower for an `8 km` solo round trip).
3. **Provenance & resolution:**
   Live forecasts come from Open-Meteo `domains=cams_global` (~45 km grid). Provider `us_aqi` is always labeled **Modelled US AQI** and distinguished from India's official CPCB National AQI.

## 3. Constrained Gemini Decision Editor & Fallback

At runtime, Gemini does **not** compute numbers, invent times, or issue health/medical advice. The server builds a bounded `FactBundle` containing only verified `ActionId`s, scoped `EvidenceId`s, allowed `ReasonKind`s, and fixed constraints.

Gemini returns structured JSON (`actionOrder` + `reasons`), which `validateGeneratedBrief` verifies against:

- Allowlisted action IDs (no duplicates, max 3, caution-first priority enforced)
- Scoped `evidenceIds` (an evidence ID for commute CO₂ cannot be attached to a walk shift)
- Exact match against server-reviewed explanation templates (`getReviewedExplanation`) so no arbitrary unreviewed prose or fabricated claims reach the UI

If `GEMINI_API_KEY` is absent, the 8-second deadline expires, or semantic validation rejects an output, `generateGroundedBrief` falls back seamlessly to `buildRulesBrief` using the exact same `FactBundle` and labels the response **Rules-based brief**.

## 4. Failure States & Concurrency Safety

- **Forecast resilience:** 4-second upstream timeout, 15-minute fresh cache with in-flight deduplication, up to 3-hour stale fallback (disabling new time-shift recommendations), and explicit `unavailable` state with **Open demo scenario** recovery.
- **Late-response protection:** Client async requests (`GET /api/air`, `POST /api/brief`) carry monotonic request tokens and draft/forecast context so out-of-order responses never overwrite newer edits.
