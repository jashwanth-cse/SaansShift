# PromptWars Virtual Challenge 06 — SaansShift implementation plan

**Build target:** A deployed GenAI household planner for urban air pollution  
**Research checked:** 28 November 2026, IST  
**Companion instructions:** [AGENTS.md](AGENTS.md)

## 1. Challenge, judging and 2,000-credit target

Build an **Urban Air Quality Assistant** that helps families and communities manage severe winter smog and urban air pollution. The live Challenge 06 card asks for personalized low-emission routines, practical indoor-air actions, sustainable alternatives, and clear explanations of what each choice changes. Use Google Antigravity and keep evidence of how you used it. The public event page outlines a technical submission with code and a live preview, plus a build-in-public narrative. Its sections describe the narrative differently, so prepare both a public LinkedIn post and a short technical write-up. Follow the active Challenge 06 form for required fields, formats, and link visibility. [Official Challenge 06 selector and FAQs][pw]

Hack2skill announced **Sunday, 29 November 2026 at 11:59 p.m. IST** and **three submission attempts**. The organizer says an attempt provides automated code-quality feedback, and the final **Top 400** is determined through manual evaluation after submissions close. The public materials reviewed did not disclose the weighted Challenge 06 rubric, a qualifying score, tie-break rules, or which attempt is retained for judging. Treat the portal as authoritative for those details and use the evidence checklist below as your internal rubric. The season page displays Challenge 06 as live and lists three challenges remaining, so Challenge 06 is not confirmed as the season finale. This plan assumes it is your last opportunity. [Hack2skill organizer updates][h2s] · [Official season page][pw]

| Challenge rank | Prompt Credits |
| --- | ---: |
| 1–3 | 5,000 / 4,500 / 4,000 |
| 4–7 | 3,500 / 3,000 / 2,500 / 2,200 |
| **8** | **2,000** |
| 9–10 | 1,800 / 1,600 |
| 11–20 / 21–30 / 31–40 / 41–50 | 1,500 / 1,400 / 1,300 / 1,200 |
| 51–75 / 76–100 / 101–200 | 1,100 / 1,000 / 900 |
| 201–300 / 301–400 | 700 / 500 |

If you need **2,000 additional credits** from the main challenge, aim for **rank 8 or better**. If your current balance is 500 and the item costs 2,000, rank 20 or better would reach the total. The Challenge 06 announcement and payout table cover ranks through 400. A generic page section still mentions 50 finishers. The season page also advertises 4,000 credits for the top five Instagram reels per challenge. Consider a reel only after the main submission is secure and the dashboard confirms Challenge 06 eligibility, deadline, and entry instructions. Verify your balance, item price, and availability in the store. The event page gives **1 January 2027** as the credit expiry date. [Official payout table and rewards][pw] · [Challenge 06 announcement][h2s] · [Swag catalog][swag]

### What to prove to reviewers

| Evidence area | What a reviewer should see | Proof to ship |
| --- | --- | --- |
| Challenge fit | A family resolves a routine conflict, gets an indoor action, and compares a lower-emission commute | One no-login flow with all three tasks and direct impacts |
| GenAI contribution | Gemini turns household constraints into a short, context-specific plan grounded in evidence | Show which mode ran, cited factors and rules, and how the answer changes when a constraint changes |
| Technical quality | A clean build, small typed modules, and predictable failure behavior | Lockfile, CI, tests, prompt schema, environment sample, and run instructions |
| Trust and impact | Two independently computed metrics with different units and assumptions | Formula drawer, labeled data mode, reference links, and edge-case tests |
| Usability | A working public link, a quick demo, readable charts, and keyboard-operable controls | Test from an anonymous browser at desktop and mobile sizes |
| Build process | An actual Antigravity prompt, a decision it helped implement, and the resulting verification | Thin prompt log, real screenshots, README, technical write-up, and public post |

### Three-attempt strategy

1. **Attempt 1** after the deployed core flow works on a cold browser. Confirm the portal’s required assets and attempt replacement behavior before using an attempt. Record time, commit SHA, score, and feedback privately.
2. **Attempt 2** only after fixing high-value feedback. Prioritize broken setup/build links, functional regressions, data provenance, Gemini reliability, accessibility, and README clarity.
3. **Attempt 3** if a material fix or stronger release is ready. Check all links from a clean browser, record the submitted commit and success state, and finish with a buffer. Avoid spending an attempt on cosmetic edits alone. Use the same event account throughout.

## 2. Product decision

**SaansShift — make a household plan on a bad-air day.** A parent needs to keep school pickup fixed, decide whether to move a walk, choose an available commute mode, and manage cooking smoke. A city-level air reading answers what the forecast says. SaansShift shows what this household can change and the modeled effect of each change.

Public entries already advertise AQI dashboards, Gemini routines, indoor-air suggestions and commute modeling. The product bet is a **constraint-aware before/after interaction**. Keep the baseline visible, preview a single change, show the resulting impact against that baseline, and let the user apply or undo it. Make missing or unfavorable data obvious. This is an original interaction design informed by a scan of public submissions. [Urban Air Assistant listing][market1] · [SwachhVayu public feature list][market2] · [AirWise public feature list][market3]

### The review journey

1. Open at `/` and choose **Try Delhi winter demo**. The scenario loads immediately without an account. A persistent **Demo scenario** label marks synthetic data. **Use live forecast** opens a city picker for Delhi, Noida, Gurugram, Lucknow, and Chennai using curated city-center coordinates.
2. See the **Baseline** timeline showing fixed school pickup, a flexible walk and a commute. Each activity shows its local time, duration, and whether it can move. A compact forecast strip shows PM₂.₅ and the baseline/candidate intervals.
3. Preview the walk shift, inspect the particulate comparison, and apply it. Pickup stays fixed. Preview the commute swap and see trip CO₂ change while the walk comparison stays the same. Undo either decision without losing the other.
4. Open **At home** and set kitchen exhaust availability. Show a relevant, sourced action with a plain-language explanation of the expected direction of impact. Provide an alternative for a home without outdoor-vented exhaust.
5. Choose **Explain my plan** for the Gemini-generated brief and open a **Why this?** panel for underlying facts, formulas and sources. From a reviewed plan, **Copy community note** exports a short, private-input-free bulletin for a family or residents’ group. Clipboard failure offers selectable text. The app never transmits the note to a messaging service.

### UX requirements

- One responsive workspace with a narrow top bar, evidence strip, baseline/proposed timeline, right-side impact rail on wide screens, then indoor actions. On mobile, put the affected metric immediately below the preview. Start with meaningful controls in the first viewport. Link to methodology from each metric.
- Use warm off-white, charcoal, amber for elevated conditions, and teal for proposed changes. Use a system font or a locally available readable font. Use text and line styles as well as color for forecast states. Keep headings and buttons literal. Use an accessible HTML data table or data list as an alternative to the forecast chart.
- Show a loading indicator, an explicit unavailable forecast, stale forecast timestamps, no comparable window, no eligible alternate mode, an all-day elevated condition, an API timeout, and Gemini fallback. Every status has an explanation and a relevant action where applicable. Leave keyboard focus predictable and use a polite live region for recalculated metrics.
- Keep setup edit controls small. City, household preference (general or extra caution), activity time/duration, eligible flexible window, one-way commute distance, available modes, car passengers, and vented exhaust are enough. Demo has meaningful defaults. Ignore accounts, precise location, disease collection, map routing, sensors, payments, alerts, and background jobs for this release.

## 3. Data and scientific boundaries

| Domain | Source and implementation decision |
| --- | --- |
| Outdoor forecast | Open-Meteo Air Quality API, explicitly `domains=cams_global`, `hourly=pm2_5,us_aqi`, UTC Unix timestamps where supported and `forecast_days=2`, queried by server using the selected city’s coordinates. Validate the payload and display time in `Asia/Kolkata`. Check live requests against the API docs. |
| Resolution | Global CAMS data is about 45 km and model-derived. Attribute CAMS ENSEMBLE and Open-Meteo in UI and README. Show forecast valid times, fetched time, and city label. Avoid neighborhood, street, indoor and sensor claims. Follow Open-Meteo’s free service terms and limits. |
| Index standard | PM₂.₅ in µg/m³ is the main evidence. Use the provider-supplied US AQI as a conservative display and recommendation guard when available, labeled **Modelled US AQI**. India’s official CPCB index has a separate methodology and averaging windows. Link to official guidance and avoid relabeling provider values as CPCB AQI. |
| Indoor actions | Use an editorial action catalog based on EPA indoor PM guidance and WHO personal-intervention guidance. Include sources and the expected direction of change. The app has no indoor concentration measurement. Personal medical advice and safety guarantees are outside the product. |
| Commute estimate | India GHG Program road transport technical paper, summary tables. Demo petrol hatchback factor `0.130 kg CO₂/vehicle-km` (<1,400 cc baseline column) and intracity bus factor `0.015161 kg CO₂/passenger-km`. These are historical illustrative operating factors. Compare direct operating CO₂ on like terms, with boundaries in the formula drawer. Bus factor excludes BRTS and intercity buses. |

[Open-Meteo API and attribution][meteo] · [Open-Meteo terms][meteoTerms] · [CPCB National AQI methodology][cpcb] · [AirNow U.S. AQI categories][airnow] · [WHO guidance][who] · [EPA indoor PM sources][epa] · [India GHG Program factor tables][ghg]

### Deterministic comparisons

**Outdoor activity.** For a covered activity interval, compute `PM2.5-time proxy = Σ(hourly modeled PM₂.₅ × hours of overlap)`. Units are **µg·h/m³**. Clip hourly coverage to the selected activity and map by timestamps, including midnight. Require complete coverage of baseline and candidate for the whole duration. Validate values, preserve zero, and treat null/missing hours as unknown. Compute `baseline − candidate` and show percentage only when the baseline is positive. Keep full precision until rendering. Compare one walk for v1. Treat the result as a modeled ambient concentration-time proxy, with no estimated inhaled dose or change in health risk. Changing the timing of cooking or travel mode does not add to this metric.

**Candidate selection.** For a flexible activity, search 30-minute start increments within its allowed window, with the same duration, within the forecast and future relative to the scenario clock. Preserve fixed events, discard overlaps, and respect the user’s availability and blocked intervals. Sort by proxy ascending, then smallest absolute time shift, then earliest start. Offer a comparison when at least 15% and 5 µg/m³ time-weighted average improvement exist. These are product filters for meaningful comparisons. They are not medical thresholds. Show the reason when no candidate qualifies. Fixture time is frozen and displayed. Live comparisons use server time and UTC internally.

**Caution rule.** At a candidate’s overlapping hours, if modeled US AQI is missing or any overlapping value is 101 or higher, keep indoor/postpone as the primary option for flexible activity. A lower-concentration interval may still be shown as evidence without an apply-as-recommended control. With the **extra caution** preference, also prioritize an indoor option when a candidate is above 50. These are conservative product rules keyed to the provider’s US scale, with local official advisories taking precedence. Keep fixed essentials visible and avoid suggestions to skip them. Avoid generic “safe time,” auto-increased outdoor time, and promises about risk. Continue to rank commute CO₂ separately.

**Commute.** For one traveler on a specified round trip, `car CO₂ = 2 × oneWayKm × carFactor / carPassengers` and `bus CO₂ = 2 × busOneWayKm × busFactor`. Collect car occupancy including driver. Default bus one-way distance to the car distance and label the assumption, with an editable bus distance. Walking may be shown as zero direct trip CO₂ only if the user marks it available, with no automatic outdoor health recommendation. For an unsupported mode display qualitative impact. Preserve increases and flat comparisons. A switch with lower CO₂ does not imply lower personal exposure. No life-cycle, fleet-wide, cost or pollution-reduction claim follows from this estimate.

**Indoor catalog.** Give each action an ID, applicability flags, reason, caveat, impact direction, and source IDs. Examples include using an existing kitchen exhaust that vents outside when cooking, reducing indoor particle sources such as incense where feasible, and considering a suitable particle air cleaner if available. With no vented exhaust, provide source-reduction alternatives. Where outdoor pollution is elevated, avoid a generic “open your windows now” recommendation. Respect appliance instructions and local advisories. Keep guidance educational and avoid numeric indoor improvements without measurements.

**Fixture oracle.** Freeze the labeled synthetic Delhi winter scenario at 07:00 IST on a weekday. Set the baseline walk to 08:00–08:30, its candidate search window to 12:00–15:00, and fixed pickup to 13:30–14:00. Assign hourly PM₂.₅ of 160 µg/m³ at 08:00 and 64 µg/m³ at 12:00, with higher concentrations in the other feasible candidate hours. Set the synthetic candidate US AQI to 85 and the profile to general. Use a separate US AQI series because the index incorporates averaging windows and multiple pollutants. The outdoor proxy changes from **80 to 32 µg·h/m³**, or **60% lower**. Add an 8 km one-way solo petrol hatchback commute and an 8 km one-way intracity bus option. Compare **2.08 vs 0.24 kg CO₂**, or **1.84 kg lower per traveler per round trip**. These are synthetic scenario calculations. Add fixtures with sustained US AQI ≥101 and with missing hourly PM₂.₅. Keep fixture values out of live mode.

## 4. Implementation architecture

**Default stack:** Node.js 22, Next.js App Router, TypeScript strict mode, CSS Modules or the existing repo’s styling system, Zod, `@google/genai`, Vitest, Playwright, npm and a lockfile. Single service, browser-owned draft state, no database. Use Google Cloud Run if an authorized project and billing are ready. Otherwise use an already-authorized Node-capable host. The deploy needs server functions for live forecast and Gemini. Pin dependencies, set bounded timeouts, and test with a clean checkout. [Gemini structured output][gemini] · [Gemini model IDs][models] · [Cloud Run Node deployment][run]

```text
src/app/                         Workspace, methodology and route handlers
src/components/planner/           Timeline, candidate comparison, impact, brief
src/domain/                      Types, time overlaps, planning rules, factors
src/server/                      Forecast and Gemini adapters, cache, validation
src/data/                        City coordinates, fixture, sources, indoor catalog
tests/                           Domain, route behavior, browser flow
docs/                            Judge guide, prompt log, technical write-up
```

| Interface | Behavior |
| --- | --- |
| `GET /api/air?city=delhi` | Validate an allowlisted city ID. Return normalized hourly data, provider, `fetchedAt`, valid range, and freshness. Use versioned fixture data exclusively for the demo. Return a named unavailable state if no real cached data remains. |
| `POST /api/brief` | Accept bounded structured household choices and active mode. Rebuild the plan server-side from provider data or fixture selection. If forecast refresh invalidates a selected swap, return a named plan-changed response with a replacement snapshot. Return the authoritative plan, evidence references, constrained brief and generation mode. |
| `GET /api/health` | Respond with app readiness only. Verify provider connectivity through separate deployment smoke tests. |

Keep the domain module pure and shared by server and browser so comparisons and apply/undo render immediately. Build the current UI view from the baseline plus selected swap IDs. Keep baseline immutable and recompute derived values rather than mutating totals. Key selection and in-flight requests to city, active scenario, draft revision and forecast version. Discard late responses after edits. Persist only the minimal draft to browser storage with a version and **Reset plan** control. Store no personal names, addresses, conditions, or free-form health information.

Use server-only provider secrets and a configurable `GEMINI_MODEL`. Pick a stable Flash or Flash-Lite model supported by the configured key, for example `gemini-3.5-flash-lite` if available. Read the pinned SDK’s structured-output interface when implementing. Use a 4-second forecast deadline, 8-second model deadline as an initial budget, 15-minute forecast revalidation and a bounded cache keyed by city with in-flight deduplication. A previously retrieved forecast qualifies as stale fallback for up to three hours if valid times still cover the comparison. Stale mode shows its age and disables new time recommendations. When live data is unavailable, show an explicit **Open demo scenario** action. Treat provider fields as untrusted data, cap request size, validate enums/ranges, and use basic quota protection appropriate to the hosting setup. In-memory limits apply per instance. Omit household input and secrets from logs. Avoid any client-side key, remote URL injection, or exposed diagnostic payload.

### Gemini work and fallback

Runtime Gemini acts as an **air-quality decision editor**. The server supplies a bounded fact bundle with the active household preference, eligible and chosen actions, immutable event constraints, impact metric IDs, and source IDs. Gemini prioritizes available actions and explains their relevance to the current household. It does not generate measured values, times, causal guarantees, or medical advice. Avoid chat and external model tools for v1. Request JSON and validate it semantically before use.

```ts
type GeneratedBrief = {
  actionOrder: ActionId[]; // Available actions only. At most three unique IDs.
  reasons: Array<{
    actionId: ActionId;
    evidenceIds: EvidenceId[]; // Supplied IDs only, scoped to this action.
    reasonKind: ReasonKind;    // Allowlisted, e.g. fixed_event, vented_exhaust.
    explanation: string;       // Short context, plain text, no figures or advice.
  }>;
};
```

Send integer/string IDs and explicit facts as data. Request one evidence-backed reason per selected action. Render all numbers, times, cautions and citations from the vetted fact bundle. Use the domain planner’s priority order for all constraint and caution actions. Gemini may rank the remaining optional actions and tailor explanations. Reject duplicate or unknown IDs, unsupported evidence scopes, invalid reason kinds, unsafe narrative, schema failures, or oversized output. Render text as text and use reviewed templates for cautions and indoor guidance. On missing key, quota, timeout or rejection, return a deterministic brief from the same facts with **Rules-based brief** displayed. A successful response shows **Gemini brief**. Test both. Keep demo data mode independent of AI generation mode, so a demo scenario can exercise real Gemini.

Keep `docs/antigravity-log.md` with timestamped prompts, actual screenshots where appropriate, experiment changes, and proof of use. Record at least one failure or revision, such as preserving pickup when all editable windows overlap. Include a short example of the runtime grounding instructions and paired inputs with distinct outcomes. Use evidence from observed runs only.

## 5. Build order and timebox

The goal is one verified, deployable core release today and refinement tomorrow. Reserve a buffer of at least two hours before the published deadline.

| Elapsed work | Owner role | Exit test |
| --- | --- | --- |
| 0–30 min | Lead and release reviewer | Read Challenge 06 portal, record rubric or field requirements if available, verify repo state, environment, deploy target and exact deadline |
| 30–135 min | Planner engineer and UX designer | A labeled fixture runs end to end locally. Preview/apply/undo changes the relevant metric and keeps pickup fixed |
| 135–225 min | Data and AI engineer | Live forecast path, evidence panel, Gemini JSON validation and visible rules fallback work |
| 225–315 min | QA and accessibility reviewer | Domain, route and browser checks pass. Test mobile lifecycle, keyboard and unavailable modes |
| 315–390 min | Release owner | Public deployment is reachable without login. Repo setup copied to a clean directory works. Submit first valid release when ready |
| Next 90–150 min | Lead and release reviewer | Fix actual scoring feedback, improve demo comprehension, capture final proof and submit an updated release if warranted |

If time slips, cut a second demo preset or alternate styling first, then optional chart enhancements. Keep accessible comparison, indoor advice, Gemini with fallback, at least one independently computed metric for timing and one for commute, community note, real deployment, and submission material. Freeze new features by **6:30 p.m. IST on 29 November** and target final submission by **9:30 p.m. IST** if the announced cutoff still holds. The dashboard’s displayed requirements take precedence.

### Acceptance and evals

- **Domain:** Expected fixture metrics. Null, zero, invalid units, missing AQI, time crossing midnight, partial hours, edge overlaps, locked events, ties, flat and worse alternatives, and arithmetic/rounding. A normalized forecast gap must produce unknown, never zero.
- **Forecast:** Mock provider for 429, timeout, malformed arrays, stale and unavailable. Run a separate real smoke request on the chosen host. Keeping a fixture loaded must never show a live badge.
- **Gemini:** Exercise missing key, quota error, timeout, unknown IDs, mismatched action/evidence, wrong schema and unsupported claims. Run real model comparisons on general, extra caution, no exhaust and fixed schedule. Show actual generation mode and useful content when facts change. Verify client bundles and repo exclude credentials.
- **Browser:** Anonymous cold launch → demo → preview/apply/undo → indoor setup → Gemini or visibly labeled fallback → copy note. Switch to a live city and handle timeout. Exercise 375 px and 1280 px layouts, keyboard-only interaction, labels and focus. Run an accessibility scan on the main route and verify no critical violations. Spot-check high contrast and loading announcements manually.
- **Continuous checks:** `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e`. Add a CI job and use controlled fixtures or mocks for repeatability. Keep true provider checks as separate smoke tests. Use practical performance targets, record the observed environment, and describe gaps honestly.

## 6. Submission package

| Asset | Minimum content |
| --- | --- |
| Live preview | Direct HTTPS link, no login required, demo visible on first screen, live and generation state labeled |
| Source and README | Project purpose, 30-second review path, setup and env names, test commands, architecture, data limitations and sources, screenshots, and a release SHA |
| Technical write-up | Household decision conflict, Gemini evidence constraints, proxy and CO₂ math, failure behavior, Antigravity prompt iterations and verified outcomes |
| LinkedIn draft | What you built, why it matters, one real build decision and one actual demo finding, plus app and code links. Follow portal-specific tags and public visibility if required |
| Walkthrough | If requested by the form, record the required format. Otherwise prepare a short backup clip and use it in build-in-public material as appropriate |

**75-second walkthrough:** Show Delhi demo at 0–10 s. At 10–27 s, move the walk and show **80 → 32 µg·h/m³** while pickup stays fixed. At 27–42 s, switch car to bus and show **2.08 → 0.24 kg CO₂**. At 42–57 s, toggle exhaust and request the Gemini brief with evidence. At 57–68 s, note forecast resolution or show unavailable data behavior. Finish with the public app and commit link. Keep the fixture label legible whenever quoting metrics.

Verify code, deployment, narrative visibility, any form-specific video asset, and working links before the participant submits. Record the final commit, deployed revision, time, portal receipt and whether further attempts remain. Credits and final rankings are organizer outcomes after review.

### Antigravity kickoff

Place both Markdown files at the repository root. Open the workspace in Antigravity and send:

```text
Act as SaansShift's technical lead and release owner. Read AGENTS.md and
PROMPTWARS_CHALLENGE_06_PLAN.md in full. Check the current repo and any
Challenge 06 portal instructions I provide. Start with the Delhi fixture
vertical slice, then implement verified live data, grounded Gemini briefs,
failure states, tests, deployment readiness, and the judge package. Run the
app and exercise the complete browser flow. Continue through recoverable
failures and record actual evidence. Ask only for a concrete blocker such as
missing credentials for a verified deployment. Leave the contest submission
and social publishing for me.
```

[Official Antigravity workspace rules][anti]

[pw]: https://promptwars.in/promptwarsVirtual.html
[h2s]: https://in.linkedin.com/company/hack2skill
[swag]: https://swagstore.hack2skill.com/items
[meteo]: https://open-meteo.com/en/docs/air-quality-api
[meteoTerms]: https://open-meteo.com/en/terms
[cpcb]: https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D
[airnow]: https://www.airnow.gov/aqi/aqi-basics/
[who]: https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication
[epa]: https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm
[ghg]: https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf
[gemini]: https://ai.google.dev/gemini-api/docs/structured-output
[models]: https://ai.google.dev/gemini-api/docs/models
[run]: https://docs.cloud.google.com/run/docs/quickstarts/build-and-deploy/deploy-nodejs-service
[anti]: https://antigravity.google/docs/rules
[market1]: https://github.com/topics/promptwars?o=asc&s=stars
[market2]: https://github.com/Bhavana0212/swachh-vayu-ai
[market3]: https://github.com/SabarishR08/airwise-urban-air-quality-assistant
