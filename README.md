<div align="center">

# SaansShift

**A no-login, constraint-aware household air quality planner & installable PWA for Indian winter smog days.**

[![Live App](https://img.shields.io/badge/Live%20Demo-Cloud%20Run-0D5E56?style=for-the-badge&logo=googlecloud&logoColor=white)](https://saansshift-248987376812.asia-south1.run.app)
[![CI](https://img.shields.io/badge/Checks-Lint%20%7C%20Typecheck%20%7C%20Vitest%20%7C%20Playwright-141918?style=for-the-badge)](.github/workflows/ci.yml)
[![Security](https://img.shields.io/badge/npm%20audit-0%20vulnerabilities-0D5E56?style=for-the-badge)](#security--privacy-posture)
[![Accessibility](https://img.shields.io/badge/Accessibility-Automated%20checks-0D5E56?style=for-the-badge)](#verification--quality-checks)

[**Launch Live App**](https://saansshift-248987376812.asia-south1.run.app) · [**30-Second Walkthrough**](#30-second-reviewer-walkthrough) · [**Architecture**](#system-architecture) · [**Security**](#security--privacy-posture) · [**Local Setup**](#local-setup)

</div>

---

## Chosen Vertical & Target Persona

- **Vertical:** **Urban Air Quality Assistant** (PromptWars Challenge 06)
- **Persona:** Working parents and families in Indian cities (Delhi, Noida, Gurugram, Lucknow, Chennai) managing winter smog and daily household logistics one-handed on mobile without logins, clinical jargon, or time-consuming dashboards.

---

## Approach & Decision Logic

Consumer air-quality apps stop at a city-wide red AQI badge. SaansShift models daily pollution response as a **constraint-aware before/after decision problem**:

1. **Hard Schedule Constraints Stay Locked:** Non-negotiable anchors like **School pickup (`1:30–2:00 PM IST`)** are tagged `fixed: true` and excluded from all timing searches.
2. **Outdoor Timing Optimization (`src/domain/exposure.ts`):**
   - Computes an ambient **PM₂.₅ exposure proxy** (`µg·h/m³ = Σ hourly modeled PM₂.₅ × overlapHours`) across exact UTC intervals displayed in `Asia/Kolkata`.
   - Scans 30-minute candidate windows inside the user's flexible range, skips locked events and past hours, and recommends a shift only when improvement reaches at least **15%** and **5 µg/m³** time-weighted average (`8:00–8:30 AM → 12:00–12:30 PM`, **`80 → 32 µg·h/m³`**, **60% lower**), with a safe **Preview → Dismiss / Apply → Undo** loop.
   - Enforces a **Caution Guard**: if overlapping `Modelled US AQI ≥ 101` (or `> 50` under _Extra caution_) or hourly data is missing (`Unknown`), indoor/postpone guidance stays primary.
3. **Independent Commute Emissions (`src/domain/commute.ts`):** Calculates direct round-trip tailpipe CO₂ per traveler (`2.08 → 0.24 kg CO₂` for an `8 km` solo petrol hatchback → intracity bus swap) independently of outdoor timing, updating live as distance or occupants change.
4. **Adaptive Home Actions & Constrained GenAI (`src/data/indoorCatalog.ts`, `src/server/gemini.ts`):** Adapts indoor steps to kitchen exhaust, HEPA cleaner, and incense inputs, then constrains **`gemini-3.5-flash-lite`** strictly as a grounded decision editor over a bounded `FactBundle` — with deterministic **Rules-based brief** fallback.

---

## Product Screenshots

### Desktop Broadsheet (`1440×900`) — Lead Decision, Hourly Chart & Routine Ledger

<p align="center">
  <img src="docs/screenshots/desktop-default.png" alt="SaansShift Desktop Broadsheet View" width="100%" />
</p>

### Mobile PWA (`390×844`) — 4-Tab Bottom Navigation (`Dispatch · Forecast · Routine · At Home`)

<table>
  <tr>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-default.png" alt="Mobile Dispatch View" width="100%" /><br />
      <sub><strong>Dispatch</strong> — Lead walk shift &amp; compact chart</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-forecast.png" alt="Mobile Forecast View" width="100%" /><br />
      <sub><strong>Forecast</strong> — Expanded PM₂.₅ &amp; US AQI table</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-routine.png" alt="Mobile Routine View" width="100%" /><br />
      <sub><strong>Routine</strong> — Applied shifts &amp; Locked pickup</sub>
    </td>
    <td align="center" width="25%">
      <img src="docs/screenshots/mobile-demo.png" alt="Mobile At Home Gemini View" width="100%" /><br />
      <sub><strong>At Home</strong> — Gemini-ranked brief &amp; prompt JSON</sub>
    </td>
  </tr>
</table>

---

## System Architecture

```mermaid
flowchart LR
  User["Parent / Reviewer Browser &amp; PWA<br/>(Desktop + 4-Tab Mobile Nav)"] -->|"GET / , /methodology , /sw.js"| NextUI["Next.js App Router UI<br/>(Modular Client Workspace + Offline Shell)"]
  NextUI -->|"Deterministic Planning<br/>(src/domain/*)"| Domain["Pure TypeScript Engine<br/>Exposure Proxy (µg·h/m³) · Commute CO₂<br/>Fixed Anchors · Caution Guard · FactBundle"]
  User -->|"GET /api/air?city=..."| AirAPI["/api/air Route<br/>Allowlist + Rate Limiter"]
  AirAPI -->|"IPv4 HTTPS · 512 KB cap<br/>15m Cache / 3h Stale Fallback"| OpenMeteo["Open-Meteo API<br/>(CAMS Global ~45 km)"]
  User -->|"POST /api/brief<br/>(CSRF + Strict Zod + 16 KB Cap)"| BriefAPI["/api/brief Route<br/>Recomputes Server-Side FactBundle"]
  BriefAPI -->|"JSON Schema Prompt<br/>SHA-256 Cache + 8s Timeout"| Gemini["Google Gemini API<br/>(gemini-3.5-flash-lite)"]
  Gemini -->|"validateGeneratedBrief()<br/>No Digits / Claims / Scope Leak"| Guard{"Valid?"}
  Guard -->|"Yes"| BriefOut["Gemini Brief + evidenceIds"]
  Guard -->|"No / Timeout / No Key"| RulesFallback["Deterministic Rules-Based Brief<br/>(Same Verified FactBundle)"]
```

---

## Dynamic Data vs. Labeled Synthetic Scenarios

SaansShift never hides static mocks behind a "live" badge:

| Mode                                   | Source & Behavior                                                                                                                                                                                                                                                                                                         | Provenance Label in UI                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| **Live Forecast (`Live`)**             | Real-time hourly `pm2_5` & `us_aqi` fetched server-side from **Open-Meteo (`domains=cams_global`, ~45 km)** across **Delhi, Noida, Gurugram, Lucknow, and Chennai**, cached 15 min with up to 3h stale-snapshot fallback and an explicit `Unavailable` error state.                                                       | `Live CAMS` / `Stale forecast` / `Unavailable`                      |
| **Synthetic Scenarios (`Demo`)**       | Deterministic 24-hour Delhi profiles (`oracle`, `high_aqi`, `missing_hour`) kept intentionally for offline evaluation, reproducible `80 → 32 µg·h/m³` verification, and edge-case testing.                                                                                                                                | `Demo (synthetic)`                                                  |
| **All Calculations (`src/domain/*`)**  | Recomputed live from current user inputs (`walkStartMin`, `walkDurationMin`, `walkWindowStartMin/EndMin`, `oneWayKm`, `busOneWayKm`, `carPassengers`, `preference`, `hasVentedExhaust`, `hasAirCleaner`, `usesIncenseOrSmoke`) and selected forecast hours.                                                               | Updated immediately on every input change                           |
| **Grounded Brief (`POST /api/brief`)** | Dynamically calls **`gemini-3.5-flash-lite`** on the live server-recomputed `FactBundle` (inspectable on screen under **"Prompt & fact bundle sent to Gemini"**). Falls back cleanly to deterministic **Rules-based brief** only when `GEMINI_API_KEY` is omitted, upstream times out, or output fails safety validation. | `Gemini-ranked brief (gemini-3.5-flash-lite)` / `Rules-based brief` |

---

## 30-Second Reviewer Walkthrough

1. **Open `/` (No Login):** Loads in **Demo (synthetic)** mode (`Dispatch` view) with **"Move your walk to 12:00 PM."** (`8:00–8:30 AM → 12:00–12:30 PM`, **80 → 32 µg·h/m³**, **60% lower**), `"School pickup stays at 1:30 PM"`, and highlighted hourly bars.
2. **Preview → Dismiss → Apply → Undo:** Click **Preview change →** to highlight the candidate slot on chart and timeline, click **Dismiss preview**, then re-preview and **Apply change**. School pickup (`1:30–2:00 PM`) stays **Locked**.
3. **Mobile PWA Navigation (`< 860 px`):** Tap **Dispatch**, **Forecast** (expanded hourly PM₂.₅ & US AQI table), **Routine**, and **At Home**, or install as a standalone PWA via `/manifest.webmanifest`.
4. **Live Commute Math:** In **Routine**, apply **Commute** (**2.08 → 0.24 kg CO₂**, `1.84 kg` lower). Expand **Edit commute distance & modes**, clear **Car one-way distance (km)**, and type `12` to watch live recalculation (**3.12 → 0.36 kg CO₂**). Undo walk and commute independently.
5. **At Home & Live Gemini Proof:** Uncheck **Outdoor-vented kitchen exhaust available** (action switches to **Skip indoor smoke and cover pans**). Expand **Prompt & fact bundle sent to Gemini**, then click **Explain my plan** to inspect the dynamic `FactBundle` and **`Gemini-ranked brief (gemini-3.5-flash-lite)`** reasons with `evidenceIds`.
6. **Live Data & Failure Modes:** Switch header to **Live** for Open-Meteo `cams_global` data, or test **All-day elevated AQI** (`high_aqi`) inside **Customize walk hours, caution & scenarios** to see the caution-first indoor state.

---

## Security & Privacy Posture

- **HTTP Security Headers ([`next.config.ts`](next.config.ts)):** Enforces `Content-Security-Policy` (`frame-ancestors 'none'`, `default-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security`.
- **CSRF, Schema & Payload Hardening ([`src/app/api/brief/route.ts`](src/app/api/brief/route.ts)):** Rejects `Sec-Fetch-Site: cross-site` (`403`), non-JSON `Content-Type` (`415`), oversized UTF-8/declared bodies `> 16 KB` (`413`), and any unknown/unexpected fields via `.strict()` Zod schemas + window bounds checks (`400`).
- **SSRF & Proxy-Aware Rate Limiting ([`src/app/api/air/route.ts`](src/app/api/air/route.ts), [`src/server/rate-limit.ts`](src/server/rate-limit.ts), [`src/server/forecast.ts`](src/server/forecast.ts)):** City coordinates come strictly from server-side allowlist `CITIES`; `getClientRateLimitKey` ignores forwarding headers unless the documented trusted-proxy mode is configured; upstream Open-Meteo streams abort cleanly past `512 KB`.
- **LLM Guardrails ([`src/server/gemini.ts`](src/server/gemini.ts)):** Prompts contain only bounded server-generated facts (no raw user prose); `validateGeneratedBrief` rejects HTML/scripts (`<script>`, `javascript:`), URLs, fabricated numbers, cross-scoped evidence, and clinical guarantees before rendering.
- **Zero-Secret & Clean Dependency Posture:** `.env*` files are excluded via `.gitignore` and `.dockerignore`; `GEMINI_API_KEY` stays strictly server-side; dependency audit status must be verified for each release; community bulletins include selected routine times and estimates; review them before sharing.

---

## Local Setup

Runs out of the box in Demo mode with deterministic Rules-based fallback (no API keys required):

```bash
git clone https://github.com/jashwanth-cse/SaansShift.git
cd SaansShift
npm ci
npm run dev
```

Open [`http://127.0.0.1:3000`](http://127.0.0.1:3000).

### Environment Variables (Optional for Live Gemini Briefs)

```bash
cp .env.example .env.local
```

| Variable         | Required | Default                          | Purpose                                                     |
| ---------------- | -------- | -------------------------------- | ----------------------------------------------------------- |
| `GEMINI_API_KEY` | Optional | Empty (uses `Rules-based brief`) | Server-only Google Gemini API key used by `POST /api/brief` |
| `GEMINI_MODEL`   | Optional | `gemini-3.5-flash-lite`          | Gemini model ID for grounded brief ranking                  |

---

## Verification & Quality Checks

```bash
npm run lint                  # ESLint + React hooks validation
npm run typecheck             # Strict TypeScript compiler check
npm test                      # Vitest domain, API, adapter, and security test suites
npm audit --audit-level=high  # Supply-chain vulnerability check
npm run build                 # Production Next.js build, /manifest.webmanifest, and SHA-256 CSP sealing
npm run test:e2e              # Playwright desktop (1440x900) & mobile (390x844) + WCAG 2.0 AA Axe scans
npm run smoke:providers       # Live Open-Meteo & Gemini / fallback provider smoke test
```

---

## Project Structure & Further Docs

```text
src/
├── domain/          # Pure TypeScript planners, exposure proxy, CO2 math, evidence, brief rules, UTC/IST time utils
├── data/            # Allowlisted cities, synthetic benchmark scenarios, EPA/WHO catalog, sources
├── hooks/           # Controller hook, persisted/API Zod contracts, and pure draft state helpers
├── server/          # Open-Meteo adapter, bounded transport, Gemini client/validator/cache, rate limiter
├── app/             # Next.js App Router pages (/, /methodology, manifest.ts) & API routes
└── components/      # Modular planner UI (LeadRecommendation, ForecastStrip, RoutineLedger, IndoorAndBriefPanel, WhyThisDrawer, MobileBottomNav)
tests/
├── domain/          # Deterministic oracle, edge-hour, commute, and indoor action tests
├── server/          # Adapter normalization, cache/stale fallback, and route validation tests
├── security/        # SSRF, CSRF, strict schema, 413/415, XFF spoofing, XSS/prompt-guard tests
└── e2e/             # Full browser desktop & mobile walkthroughs, security headers & Axe WCAG scans
```

- **Judge Evaluation Path:** [docs/judge-guide.md](docs/judge-guide.md)
- **Technical Write-Up:** [docs/technical-writeup.md](docs/technical-writeup.md)
- **Video Recording & Voiceover Script:** [docs/video-walkthrough-script.md](docs/video-walkthrough-script.md)
- **Antigravity Build Log:** [docs/antigravity-log.md](docs/antigravity-log.md)

---

## Assumptions, Limitations & Scientific Boundaries

### Explicit Modeling Assumptions

- **Regional ~45 km Grid Resolution:** Live forecasts from [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) (`domains=cams_global`) represent regional CAMS ENSEMBLE model grid cells (~45 km) — not street-level monitors, hyperlocal corridors, or indoor air concentration sensors.
- **Exposure Timing Proxy Only:** `µg·h/m³` captures ambient concentration-time overlap across modeled hours as a relative timing comparison tool; it does not estimate inhaled dose, indoor infiltration, or individual clinical risk. Missing (`null`) hours stay `Unknown` and are never treated as zero.
- **Modelled US AQI ≠ Official CPCB NAQI:** Provider `us_aqi` is explicitly labeled **Modelled US AQI** and never equated with India's official [CPCB National AQI](https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D), which uses distinct pollutant averaging windows and breakpoints.
- **Default Commute & Bus Distance:** Intracity bus one-way distance defaults to the user's car one-way distance (labeled `(assumed = car)`) unless explicitly edited; calculations use illustrative historical operating factors from the [India GHG Program Road Transport Technical Paper](https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf) (`0.130 kg CO₂/vehicle-km` petrol hatchback `<1,400 cc`; `0.015161 kg CO₂/passenger-km` intracity bus, excluding BRTS/intercity), while rail/metro shifts remain qualitative. Lower CO₂ does not imply lower personal PM₂.₅ exposure.
- **Candidate Search Stride & Threshold:** Flexible walk shifts evaluate 30-minute increments and trigger only above **15%** and **5 µg/m³** TWA improvement so minor forecast noise does not disrupt household routines.

### Cited Sources

- **Indoor Guidance:** [U.S. EPA Indoor Particulate Matter](https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm) & [WHO Personal Interventions](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication).
- **Outdoor Forecast:** [Open-Meteo Air Quality API (`cams_global`)](https://open-meteo.com/en/docs/air-quality-api) & [CPCB NAQI Reference](https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D).
- **Transport Factors:** [India GHG Program Road Transport Technical Paper](https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf).

## Current audit evidence

See [29 November audit](docs/audit-2026-11-29.md) for the baseline, reproduced defects, verification status and limitations. Historical screenshots and Antigravity logs describe earlier revisions. Evaluator scores and deployed parity require independent verification.

### Production CSP and deployment boundary

`npm run build` seals the pinned Next.js routes manifest with SHA-256 hashes of emitted static inline scripts. Production permits those scripts and same-origin external bundles, without a per-request nonce or dynamic rendering. Always deploy the complete build output; the browser suite verifies hydration and rejection of unauthorized inline scripts. Framework upgrades must preserve the manifest contract or the sealing step fails.

Forwarding headers are ignored by default (one shared per-instance quota). Set `TRUSTED_PROXY_MODE=xff-rightmost` only when ingress appends the verified client address as the final X-Forwarded-For entry and direct origin access is prevented. X-Real-IP is never trusted. Forecast and Gemini timeouts are fixed at 4 and 8 seconds respectively; they are not environment settings.
