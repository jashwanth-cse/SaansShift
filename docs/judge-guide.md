# SaansShift — Judge Guide

**Live App:** [`https://saansshift-248987376812.asia-south1.run.app`](https://saansshift-248987376812.asia-south1.run.app) (no login required)

## 75-second evaluation path

1. **0–10s (Cold launch, no login):** Open `/` directly. Confirm the **Demo (synthetic)** badge is visible, **"Move your walk to 12:00 PM."** leads the **Dispatch** screen, and **"School pickup stays at 1:30 PM"** is fixed.
2. **10–27s (Outdoor timing + fixed constraint):** Click **Preview change →**, inspect the highlighted candidate bar (`12P`, `64 µg/m³`), click **Apply change**. Confirm:
   - Proposed walk moves to `12:00–12:30 PM`.
   - School pickup remains **Locked** at `1:30–2:00 PM` in **Today's routine**.
   - Outdoor proxy updates to **80 → 32 µg·h/m³** (**60% lower**).
3. **27–42s (Independent commute math & live edits):** On **Today's routine** (tap **Routine** tab on mobile), click **Preview change** → **Apply change** on **Commute**. Confirm:
   - Commute updates to **2.08 → 0.24 kg CO₂** (**1.84 kg lower** per traveler per round trip).
   - Click **Undo** on the walk and verify commute stays applied at `0.24 kg CO₂`, then re-apply the walk shift.
   - Expand **Edit commute distance & modes** and type `12` into **Car one-way distance (km)** to verify live recalculation (**3.12 → 0.36 kg CO₂**).
4. **42–57s (At home, GenAI prompt inspection & grounded brief):**
   - Switch to **At Home** (`#athome`), uncheck **Outdoor-vented kitchen exhaust available**, and verify primary indoor guidance switches to **Skip indoor smoke and cover pans**.
   - Expand **Prompt & fact bundle sent to Gemini**, then click **Explain my plan** to observe **`Gemini-ranked brief (gemini-3.5-flash-lite) · reviewed explanations`** (or **Rules-based brief** without an API key) with scoped `evidenceIds`.
   - Open **Inspect fact bundle** or `/methodology` for formulas and clickable sources.
5. **57–75s (Edge modes, Forecast tab & community note):**
   - Switch **Demo air scenario** inside **Customize walk hours, caution & scenarios** to **All-day elevated AQI** (`high_aqi`) or **Missing midday reading** (`missing_hour`) to inspect caution-first indoor priority and unknown-hour safety.
   - Switch header toggle to **Live** for Delhi, Noida, Gurugram, Lucknow, or Chennai Open-Meteo `cams_global` (~45 km) provenance and `Asia/Kolkata` timestamps (and **Forecast** tab on mobile for the expanded hourly table).
   - Expand **Community note & evidence details** and click **Copy community note**.

## Evidence & acceptance checklist

| Requirement                                                                                     | Where verified                                               |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| No-login primary flow (desktop `1440×900` & mobile `390×844` PWA)                               | `tests/e2e/planner.spec.ts`                                  |
| Delhi fixture oracle (`80 → 32 µg·h/m³`, `2.08 → 0.24 kg CO₂`, pickup locked)                   | `tests/domain/planning.test.ts`                              |
| Live numeric typing (`8` → `12` km = `3.12 → 0.36 kg CO₂`), walk `0 kg CO₂`, HEPA/incense rules | `tests/domain/planning.test.ts`, `tests/e2e/planner.spec.ts` |
| Caution rule (`≥101` general, `>50` extra caution) & missing/stale handling                     | `tests/domain/planning.test.ts`                              |
| Live CAMS adapter (512 KB cap, cache, 429/timeout stale fallback, unavailable)                  | `tests/server/adapters.test.ts`                              |
| Gemini JSON schema, semantic guard, client/prompt cache & rules fallback                        | `tests/server/adapters.test.ts`                              |
| HTTP security headers & rate limiting (400/413/429)                                             | `next.config.ts`, `tests/server/adapters.test.ts`            |
| WCAG 2.0 A/AA accessibility scan on `/` and `/methodology` (0 serious/critical)                 | `tests/e2e/planner.spec.ts`                                  |
