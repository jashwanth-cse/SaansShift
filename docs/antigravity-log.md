# Antigravity Build Log — SaansShift

**Date:** 28 November 2026 (IST)  
**Workspace:** `d:\Desktop\Hackathons\PromptWars`

## Kickoff Prompt

> Act as SaansShift's technical lead and release owner. Read AGENTS.md and PROMPTWARS_CHALLENGE_06_PLAN.md in full. Check the current repo and any Challenge 06 portal instructions I provide. Start with the Delhi fixture vertical slice, then implement verified live data, grounded Gemini briefs, failure states, tests, deployment readiness, and the judge package. Run the app and exercise the complete browser flow. Continue through recoverable failures and record actual evidence. Ask only for a concrete blocker such as missing credentials for a verified deployment. Leave the contest submission and social publishing for me.

## Key Iterations, Failures Caught & Revisions

1. **UTC vs. IST 30-Minute Hourly Bucket Alignment (`src/domain/exposure.ts`)**
   - **Failure observed:** Initial `vitest run` failed 3 tests (`computes partial hours and midnight-crossing intervals accurately`, `excludes slots overlapping fixed pickup`, `missing_hour` fixture). `indexHourlyPoints` snapped timestamps via `Math.floor(ms / 3600_000) * 3600_000`, which shifted `:00 IST` (`:30 UTC`) fixture buckets backward by 30 minutes and misaligned overlap weights.
   - **Revision:** Rewrote `computeIntervalProxy` to evaluate exact `[pt.timeMs, pt.timeMs + 3600_000)` intervals and require `coveredMs === totalRequiredMs`, supporting both `:00 UTC` (Open-Meteo `timeformat=unixtime`) and `:00 IST` (`:30 UTC` fixtures) accurately. All 18 domain and adapter tests passed on re-run.

2. **React 19 Lint Rule on Draft Hydration (`src/components/planner/SaansShiftWorkspace.tsx`)**
   - **Failure observed:** `npm run lint` flagged `react-hooks/set-state-in-effect` when restoring `localStorage` draft synchronously inside `useEffect`.
   - **Revision:** Moved draft restoration into a cancellation-safe microtask inside `useEffect` and removed unused type imports in `src/domain/planner.ts`. Re-running `npm run lint` passed with 0 errors and 0 warnings.

3. **Open-Meteo IPv6 Timeout in Node 22 (`src/server/forecast.ts`)**
   - **Failure observed:** Initial `npm run smoke:providers` timed out at 4000 ms using Node's `fetch` (`undici`) even though PowerShell `Invoke-RestMethod` returned Open-Meteo `cams_global` in 1707 ms. Testing `node:https` with `{ family: 4 }` returned HTTP 200 in 1439 ms.
   - **Revision:** Switched the default server fetcher in `src/server/forecast.ts` to an `AbortSignal`-aware IPv4 `https.get` helper (`ipv4HttpsGet`), keeping `options.fetcher` injection for unit tests. Re-running `npm run smoke:providers` returned `mode: 'fresh'` with 48 hourly points for Delhi.

4. **Visual Polish from Screenshot Review (`src/app/globals.css`, `src/components/planner/SaansShiftWorkspace.tsx`)**
   - **Failure observed:** Reviewing `docs/screenshots/desktop-demo.png` and `docs/screenshots/mobile-demo.png` showed the indoor `impactDirection` badge wrapping into a tall pill oval.
   - **Revision:** Added `.badge-tag` rectangular pill styling with `flex-wrap: wrap` on card headers and re-verified via Playwright E2E screenshots.

## Runtime Grounding Example (Observed)

In `src/server/gemini.ts`, Gemini receives a bounded `FactBundle` and must return JSON validated by `validateGeneratedBrief`. Paired behaviors verified in `tests/server/adapters.test.ts` and `tests/domain/planning.test.ts`:

- **Input A (Delhi oracle, general caution, vented exhaust = true, bus switch applied):**
  - Eligible actions include `shift_walk`, `switch_commute_bus`, `use_vented_exhaust`.
  - Validated response orders `["shift_walk", "use_vented_exhaust", "switch_commute_bus"]` with scoped `evidenceIds` (`ev_walk_proxy`, `ev_pickup_fixed`, `ev_indoor_exhaust`, `ev_commute_co2`).
- **Input B (Sustained US AQI >= 101 or no vented exhaust):**
  - `indoor_postpone_walk` is required first in `actionOrder` (any order placing an optional action ahead of `indoor_postpone_walk` is rejected), and primary indoor action switches to `reduce_indoor_combustion`.

## Verified Checks (Observed Output)

- `npm run smoke:providers`: Open-Meteo `cams_global` live (`mode: 'fresh'`, `hourlyCount: 48` for Delhi); `generateGroundedBrief` returned `generationMode: 'gemini'` (`modelId: 'gemini-3.5-flash-lite'`, `fallbackReason: null`).
- `scripts/eval-gemini.ts` (4 live `gemini-3.5-flash-lite` comparisons):
  - `general`: `["shift_walk", "switch_commute_bus", "use_vented_exhaust"]` (`generationMode: 'gemini'`)
  - `extra_caution`: `["indoor_postpone_walk", "switch_commute_bus", "use_vented_exhaust"]` (`generationMode: 'gemini'`)
  - `no_exhaust`: `["shift_walk", "reduce_indoor_combustion"]` (`generationMode: 'gemini'`)
  - `fixed_high_aqi`: `["indoor_postpone_walk", "switch_commute_bus", "use_vented_exhaust"]` (`generationMode: 'gemini'`)
- `npm run lint`: Passed (`eslint .`, 0 errors).
- `npm run typecheck`: Passed (`tsc --noEmit`, 0 errors).
- `npm test`: Passed (`2` test files, `18` tests).
- `npm run build`: Passed (`next build` production bundle).
- `npm run test:e2e`: Passed (`2` Playwright tests across `desktop` 1280px and `mobile` 375px, including `@axe-core/playwright` WCAG 2.0 A/AA scan with 0 serious/critical violations).

## Verified Screenshots

- Desktop (1280px): `docs/screenshots/desktop-demo.png`
- Mobile (375px): `docs/screenshots/mobile-demo.png`
