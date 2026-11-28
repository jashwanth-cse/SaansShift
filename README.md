# SaansShift — Household Air Quality Planner

**Make a practical household plan on severe smog days — without medical jargon, accounts, or guesswork.**

SaansShift helps urban families in India resolve real daily schedule conflicts during winter smog and elevated pollution episodes. Fixed anchors like **school pickup** stay locked while flexible outdoor activities, round-trip commute choices, and indoor smoke controls are compared cleanly against an immutable baseline.

- **Live Deployment (No Login Required):** [`https://saansshift-248987376812.asia-south1.run.app`](https://saansshift-248987376812.asia-south1.run.app)
- **Repository:** [`https://github.com/jashwanth-cse/SaansShift`](https://github.com/jashwanth-cse/SaansShift)
- **Video Walkthrough & Voiceover Script:** [docs/video-walkthrough-script.md](docs/video-walkthrough-script.md)
- **Judge Guide:** [docs/judge-guide.md](docs/judge-guide.md)

---

## 30-Second Reviewer Walkthrough

1. **Open `/` (Cold Launch, No Login):** The app loads immediately in **Demo (synthetic)** mode (`Dispatch` view) showing the top lead recommendation: **"Move your walk to 12:00 PM."** (`8:00–8:30 AM → 12:00–12:30 PM`, **80 → 32 µg·h/m³**, **60% lower** modeled outdoor exposure proxy) alongside the compact hourly PM₂.₅ chart.
2. **Preview, Dismiss, Apply & Undo Safely:** Click **Preview change →** to highlight the shifted window on the chart and routine row, test **Dismiss preview**, then click **Preview change →** and **Apply change**. Note **"School pickup stays at 1:30 PM"** (`Locked`).
3. **Mobile Bottom Navigation & PWA (`< 860 px`):** On mobile viewports (or when installed as a PWA via `/manifest.webmanifest`), switch seamlessly between **Dispatch**, **Forecast** (expanded hourly PM₂.₅ & US AQI table), **Routine**, and **At Home**.
4. **Independent Commute Math & Live Input Editing:** In **Routine**, preview and apply **Commute** to compare an `8 km` solo petrol hatchback round trip against intracity bus (**2.08 → 0.24 kg CO₂**, **1.84 kg lower per traveler per round trip**). Undo either walk or commute independently. Open **Edit commute distance & modes** and type `12` in **Car one-way distance (km)** to watch CO₂ recalculate live (`3.12 → 0.36 kg CO₂`).
5. **At Home & Grounded Gemini Brief:** In **At Home**, toggle **Outdoor-vented kitchen exhaust available** to watch indoor guidance switch from **Run vented kitchen exhaust** to **Skip indoor smoke and cover pans**. Open **Prompt & fact bundle sent to Gemini**, then click **Explain my plan** to run grounded ranking with **`gemini-3.5-flash-lite`** (or **Rules-based brief** fallback when no key is configured). Expand **Community note & evidence details** to copy a private-input-free bulletin.
6. **Live Data & Failure Modes:** Switch the header from **Demo** to **Live** for Open-Meteo `cams_global` hourly forecasts (Delhi, Noida, Gurugram, Lucknow, Chennai), or open **Customize walk hours, caution & scenarios** → **All-day elevated AQI** to inspect the caution-first state.

---

## Local Setup (Zero API Keys Needed for Demo & Rules Fallback)

SaansShift works out of the box in synthetic Demo mode with deterministic Rules-based brief fallback even with no environment variables configured.

### Prerequisites

- **Node.js** `>= 22.0.0` (LTS recommended) and **npm**

### Install & Run Locally

```bash
git clone https://github.com/jashwanth-cse/SaansShift.git
cd SaansShift
npm ci
npm run dev
```

Open [`http://127.0.0.1:3000`](http://127.0.0.1:3000) in your browser.

### Production Preview Locally

```bash
npm run build
npm run start
```

### Environment Variables (Optional for Live Gemini Briefs)

Copy `.env.example` to `.env.local` (**never commit `.env.local`**):

```bash
cp .env.example .env.local
```

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | Optional | Empty (triggers Rules fallback) | Server-only Google Gemini API key used by `POST /api/brief` |
| `GEMINI_MODEL` | Optional | `gemini-3.5-flash-lite` | Gemini model ID for grounded brief ranking |
| `FORECAST_TIMEOUT_MS` | Optional | `4000` | Upstream timeout (ms) for Open-Meteo requests |
| `GEMINI_TIMEOUT_MS` | Optional | `8000` | Timeout (ms) before falling back to `Rules-based brief` |

> **Security note:** `.env`, `.env.local`, and `.env*.local` are ignored by `.gitignore` and `.dockerignore`. API keys are strictly server-side (`src/server/gemini.ts`) and never exposed in client bundles (`NEXT_PUBLIC_*` is never used for credentials).

---

## Verification & Quality Checks

Run the complete local verification suite:

```bash
npm run lint          # ESLint + React hooks checks
npm run typecheck     # Strict TypeScript check
npm test              # Vitest domain math, API validation & adapter tests
npm run build         # Next.js production bundle + /manifest.webmanifest
npm run test:e2e      # Playwright desktop (1440x900) & mobile (390x844) + Axe WCAG 2.0 A/AA scans
```

To verify live upstream providers (`Open-Meteo CAMS Global` and optional `Gemini` key):

```bash
npm run smoke:providers
npx tsx scripts/eval-gemini.ts
```

---

## Architecture & Engineering Highlights

| Directory | Responsibility |
| --- | --- |
| `src/domain/` | Deterministic planning (`planner.ts`), UTC/IST overlap math & singleton `Intl` formatters (`time.ts`), exposure proxy (`exposure.ts`), India GHG commute CO₂ (`commute.ts`), strict contracts (`types.ts`) |
| `src/data/` | Allowlisted cities (`cities.ts`), labeled synthetic Delhi scenarios (`fixtures.ts`), EPA/WHO indoor source-control catalog (`indoorCatalog.ts`), cited references (`sources.ts`) |
| `src/server/` | IPv4 Open-Meteo adapter with 512 KB response guard, 15-min cache, 3-hr stale fallback, 4s timeout, in-flight dedup (`forecast.ts`); constrained Gemini adapter with SHA-256 prompt cache, JSON schema + semantic guard (`gemini.ts`); per-IP token rate limiter with expired-bucket pruning (`rate-limit.ts`) |
| `src/app/` | Next.js App Router pages (`/`, `/methodology`), PWA manifest (`/manifest.webmanifest`), API routes (`/api/health`, `/api/air`, `/api/brief`) with Zod schemas & HTTP security headers (`next.config.ts`) |
| `src/components/planner/` | Modular editorial UI: `SaansShiftWorkspace.tsx`, `ForecastStrip.tsx`, `RoutineLedger.tsx`, `IndoorAndBriefPanel.tsx`, `MobileBottomNav.tsx`, `WhyThisDrawer.tsx` |
| `public/` | Service worker (`sw.js`) for offline app-shell caching (`/`, `/methodology`, icons) with `/api/*` network pass-through + installable PNG icons |

### Deployment (Google Cloud Run)

A multi-stage, non-root Node 22 [Dockerfile](Dockerfile) builds the Next.js bundle and prunes dev dependencies (`npm prune --omit=dev`) for Cloud Run (`asia-south1`, port `8080`).

---

## Scientific Boundaries & Cited Sources

- **Outdoor Forecast:** Open-Meteo Air Quality API (`domains=cams_global`, ~45 km CAMS ENSEMBLE regional grid). Modeled ambient grid values only — never claimed to equal street-level monitors, neighborhood sensors, or indoor concentrations.
- **AQI Labeling:** Provider `us_aqi` is explicitly labeled **Modelled US AQI** and never equated with India's official [CPCB National AQI](https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D).
- **Commute Operating Factors:** Illustrative historical operating factors from the [India GHG Program Road Transport Technical Paper](https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf) (`0.130 kg CO₂/vehicle-km` petrol hatchback `<1,400 cc`; `0.015161 kg CO₂/passenger-km` intracity bus, excluding BRTS/intercity).
- **Indoor Interventions:** Educational source-reduction steps aligned with [U.S. EPA Indoor PM](https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm) and [WHO Personal Interventions](https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication).
