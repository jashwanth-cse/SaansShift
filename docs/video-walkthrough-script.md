# SaansShift — Challenge 06 Video Walkthrough & Voiceover Script

**Target Duration:** ~3 minutes 20 seconds (strictly under the **4-minute** contest cap)  
**Submission Format:** Unlisted YouTube link OR Public Google Drive video ("Anyone with the link" — verify in an **incognito window** before submitting)  
**Live App URL:** `https://saansshift-248987376812.asia-south1.run.app` (no login required)

---

## Pre-Recording Checklist (from the Challenge 06 Video Guide)

1. **No pre-filled typing tricks:** Type changed numbers live on screen (e.g., changing commute distance from `8` to `12` km), and pause 1–2 seconds so judges can read the inputs and outputs.
2. **Follow the real user flow start-to-finish:** Begin at landing (`Dispatch`), act on the lead outdoor recommendation, switch to `Routine` for commute + live edits + locked school pickup, check `Forecast`, go to `At Home` for indoor settings + GenAI brief, and conclude with live data + edge/failure cases.
3. **Show GenAI in action clearly:** Point out the exact moment you open **"Prompt & fact bundle sent to Gemini"**, click **"Explain my plan"**, wait for **"Gemini brief"** (`gemini-3.5-flash-lite`), and **change an input live** (unchecking exhaust / changing km) and click **"Explain my plan"** again to prove the response updates dynamically from the new facts.
4. **Show success AND edge/error states:** Show the `high_aqi` ("All-day elevated AQI") **Caution** state and offline/unavailable forecast recovery back to **Demo (synthetic)** or **Live CAMS**.
5. **Show mobile bottom navigation & PWA installability:** Record at mobile width (`390×844` phone preview or Chrome DevTools device toolbar) alongside desktop (`1440×900`) — or show desktop first, resize/toggle mobile device frame to show the 4-tab bottom bar (`Dispatch`, `Forecast`, `Routine`, `At Home`) and the PWA install/standalone prompt.
6. **Cursor clarity:** Move the cursor deliberately and avoid rapid scrolling. Turn off browser notifications.

---

## Shot-by-Shot Script & Voiceover

### Scene 1 — Opening & Problem Statement (`0:00 – 0:25`)
* **On Screen:** Open `https://saansshift-248987376812.asia-south1.run.app` in a clean incognito browser window (`1440×900` desktop OR mobile `390×844` — recommended: start on Desktop `1440×900`, or split-screen with mobile). Show no login screen; the **SaansShift** planner loads directly in **Demo (synthetic)** mode (`Dispatch` view). Hover briefly over the top bar (`Delhi`, `Demo / Live`, `Demo (synthetic)` badge) and the lead headline **"Move your walk to 12:00 PM."**
* **Voiceover:**
  > "Families in Indian cities during winter smog don't just need another static AQI number — they need to know *what* in today's schedule can actually move, what stays fixed, and what to change at home without medical jargon. This is **SaansShift**, a no-login household air quality planner built for PromptWars Challenge 06. Let's walk through it end to end like a parent checking air conditions before leaving home."

---

### Scene 2 — Core Walk Shift Flow: Preview, Dismiss, Apply & Fixed Anchor (`0:25 – 0:58`)
* **On Screen:**
  1. Point cursor at **"Move your walk to 12:00 PM."**, **"8:00–8:30 AM → 12:00–12:30 PM"**, **"60% lower modeled outdoor exposure proxy"**, and **"Suggested impact: 80 → 32 µg·h/m³"**.
  2. Click **"Preview change →"**. Pause 1 second so the `Previewed` amber/teal highlight on the hourly bar chart and routine row is clearly visible.
  3. Click **"Dismiss preview"**, then click **"Preview change →"** and **"Apply change"**. Point out **"Current plan impact: 80 → 32 µg·h/m³"** and **"School pickup stays at 1:30 PM"**.
  4. On **Routine**, hover over the **School pickup (`1:30–2:00 PM`)** row showing the **Lock icon (`Locked`)** badge ("Fixed commitment — never moved").
* **Voiceover:**
  > "Right at the top, SaansShift leads with one actionable change calculated in deterministic domain code: moving our morning walk from 8 AM to 12 PM cuts our modeled outdoor exposure proxy by 60 percent, from 80 to 32 micrograms-hours per cubic meter. Watch how preview works safely before changing the plan — I can click **Preview change**, inspect the shifted window on the hourly PM2.5 chart, dismiss it, or hit **Apply change** to commit it. Meanwhile, **School pickup at 1:30 PM** is marked **Locked** — fixed family commitments are never moved by the optimizer."

---

### Scene 3 — Mobile Experience, Bottom Navigation & PWA (`0:58 – 1:30`)
* **On Screen:**
  1. Switch Chrome DevTools to mobile (`390×844` or show your phone screen). Point out the clean **4-tab bottom navigation bar**: **Dispatch**, **Forecast**, **Routine**, **At Home**, plus the PWA install badge/menu in Chrome (or tap **"Install app"** when prompted / open the installed standalone PWA window).
  2. Tap **Forecast** tab in the bottom nav to show the hourly chart plus the automatically expanded **Hourly PM2.5 & US AQI table** (`CAMS` resolution caveats visible).
  3. Tap **Routine** tab in the bottom nav.
* **Voiceover:**
  > "Because parents check this one-handed on a phone, SaansShift ships as an installable **Progressive Web App** with a dedicated mobile bottom navigation bar across four focused screens: **Dispatch**, **Forecast**, **Routine**, and **At Home**. Tapping **Forecast** surfaces the full hourly breakdown and data provenance table cleanly on mobile without crowding the first screen. Now let's switch to the **Routine** tab."

---

### Scene 4 — Live Input Typing & Independent Commute Math (`1:30 – 2:05`)
* **On Screen:**
  1. On **Routine**, point to **Commute (`2.08 → 0.24 kg CO₂`)**. Click **Preview change**, then **Apply change** (shows `1.84 kg lower`). Notice **Outdoor walk** can still be undone independently (`Undo`) without touching **Commute**.
  2. Open **"Edit commute distance & modes"**. Clear the **"Car one-way distance (km)"** box, **type `12` live on screen**, and pause 1.5 seconds so the CO₂ comparison visibly recalculates (`3.12 → 0.36 kg CO₂`).
* **Voiceover:**
  > "Separate from outdoor PM2.5, the **Routine** screen compares our round-trip commute in kilograms of CO2 using India GHG Program factors. Switching from an 8-kilometer single-occupant petrol car trip to intracity bus cuts round-trip emissions from 2.08 to 0.24 kilograms of CO2, and walk and commute edits undo independently. Let's test live input calculation right here: I'll clear the one-way distance and type **12** kilometers. Immediately, the calculator updates the baseline and bus alternative in real time."

---

### Scene 5 — At Home & GenAI in Action (`2:05 – 2:55`)
* **On Screen:**
  1. Tap **At Home** in the bottom navigation (or scroll to `#athome` on desktop). Point out **"Run vented kitchen exhaust"**.
  2. Scroll to **"Grounded plan summary"**. **First**, click to expand **"Prompt & fact bundle sent to Gemini"** so the verified JSON payload (`factBundle` showing `shift_walk`, `switch_commute_bus`, `use_vented_exhaust`, and `factsById`) is clearly visible on screen.
  3. Click **"Explain my plan"**. Pause as **"Explaining…"** finishes and displays **"Gemini brief (gemini-3.5-flash-lite)"** with ranked reasons and explicit `evidenceIds` tags (`ev_walk_proxy`, `ev_commute_co2`, `ev_indoor_exhaust`).
  4. **Dynamic GenAI proof:** Uncheck **"Outdoor-vented kitchen exhaust available"**. Point out that the indoor title switches immediately to **"Skip indoor smoke and cover pans"** AND the JSON inside **"Prompt & fact bundle sent to Gemini"** updates its indoor action fact (`reduce_indoor_combustion`). Click **"Explain my plan"** again and pause as the returned Gemini brief updates dynamically to explain the new combustion-reduction action!
  5. Briefly expand **"Community note & evidence details"** to show the shareable privacy-safe bulletin.
* **Voiceover:**
  > "Now let's move to **At Home** — this is where **GenAI** comes in. Gemini does not invent exposure numbers or health claims. Instead, our backend sends only this structured **Prompt & fact bundle** of verified domain outputs to **Gemini (`gemini-3.5-flash-lite`)** and validates every returned reason and evidence ID. I'll click **Explain my plan** now… and Gemini prioritizes our walk shift, commute switch, and kitchen exhaust with exact evidence tags. To prove this response is dynamic rather than hardcoded: let's uncheck **Outdoor-vented kitchen exhaust available**. Immediately, the domain rules switch our indoor action to **Skip indoor smoke and cover pans**, updating the prompt bundle live. Clicking **Explain my plan** again regenerates a fresh Gemini brief tailored to that exact home setup."

---

### Scene 6 — Live Forecast Provenance & Edge / Failure Cases (`2:55 – 3:30`)
* **On Screen:**
  1. In the top app bar, switch from **Demo** to **Live**, and switch city from **Delhi** to **Noida** or **Gurugram** (or keep **Delhi**). Wait 1–2 seconds for **"Live CAMS"** green badge and live hourly Open-Meteo data.
  2. **(Edge Case 1 — High-AQI Caution):** Switch back to **Demo**, tap **Routine** → **"Customize walk hours, caution & scenarios"** → select **"All-day elevated AQI"** (`high_aqi`). Switch to **Dispatch** and pause on the amber **Caution** headline: **"Keep your flexible walk indoors or postpone it."** (shows why SaansShift refuses to recommend an unsafe outdoor shift when no clean hour exists).
  3. **(Edge Case 2 — Offline / Unavailable Fallback):** Open Chrome DevTools → Network → select **Offline**, then click **Live** in the top bar (or toggle **Offline** before clicking **Explain my plan**). Point out the honest **Unavailable** alert ("Live forecast is unavailable right now.") with the one-click **"Open Delhi demo"** recovery button (and note that if Gemini is unreachable, `"Explain my plan"` falls back to **"Rules-based brief"** using the exact same verified facts). Turn Network back to **No throttling**.
* **Voiceover:**
  > "Finally, let's check live data and failure handling. Switching the top bar to **Live** fetches real hourly PM2.5 and US AQI forecasts for Delhi, Noida, Gurugram, Lucknow, or Chennai from Open-Meteo's CAMS model, keeping timestamps and ~45-kilometer model caveats transparent. What about edge cases? In the **All-day elevated AQI** scenario, every hour is polluted, so SaansShift displays an honest **Caution** state advising to keep the walk indoors instead of pretending a better slot exists. And if the network drops while fetching live air data, it switches cleanly to an **Unavailable** state with one-click recovery back to the Delhi demo, while Gemini gracefully falls back to a labeled **Rules-based brief**. You can try the live, no-login app at the link below. Thanks for watching!"

---

## Final Pre-Submission Check
- Video total length verified **< 4:00**
- Both **Live input typing** (`12` km) and **GenAI dynamic re-prompting** (toggling exhaust checkbox -> re-clicking `Explain my plan`) clearly readable on screen
- Cursor visible, audio clear, no personal secrets/API keys shown anywhere in browser DevTools
- Google Drive / YouTube link opened in an **incognito window** to confirm public / unlisted access works cleanly
