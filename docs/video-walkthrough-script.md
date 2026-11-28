# SaansShift — Mobile-First Video Walkthrough & Voiceover Script

**Format:** Record the entire walkthrough at **mobile width (`390×844` in Chrome DevTools Device Toolbar OR installed PWA on phone)**  
**Target Duration:** ~3 minutes 15 seconds (strictly under the **4-minute** contest cap)  
**Live App URL:** `https://saansshift-248987376812.asia-south1.run.app` (zero login required)  
**Submission Link:** Unlisted YouTube OR Public Google Drive ("Anyone with the link") — verify in Incognito before submitting

---

## Pre-Recording Setup (Challenge 06 Video Guide)

1. Open `https://saansshift-248987376812.asia-south1.run.app` in an **Incognito** Chrome window with Device Toolbar set to **iPhone 12 Pro / `390×844`** (or record directly inside the installed mobile **SaansShift PWA**).
2. Keep DevTools docked at the bottom or undocked off-screen until Scene 6 (when toggling Network **Offline**), so the mobile screen stays tall, crisp, and clutter-free.
3. Keep mouse/touch cursor clearly visible, pause 1–2 seconds after typing **`12`**, and keep audio clear with system notifications muted.

---

## Mobile Shot-by-Shot Script & Voiceover

### Scene 1 — Cold Launch on Mobile & Lead Walk Recommendation (`0:00 – 0:28`)
* **Mobile Screen:** `Dispatch` tab (`default`).
* **On-Screen Navigation:**
  1. Show the page already open in **Demo (synthetic)** mode with zero login screen.
  2. Point slowly at the top bar (`Delhi`, `Demo / Live`, `DEMO (SYNTHETIC)`), the 4-tab bottom navigation (`Dispatch`, `Forecast`, `Routine`, `At Home`), and the lead card: **"Move your walk to 12:00 PM."** (`8:00–8:30 AM → 12:00–12:30 PM`, **`80 → 32 µg·h/m³`**, **"60% lower"**, **"School pickup stays at 1:30 PM"**).
* **Voiceover:**
  > "Most AQI apps only show a red number — leaving parents guessing what in today's schedule can actually move. This is **SaansShift**, a no-login, mobile-first PWA built for PromptWars Challenge 06. Right from the **Dispatch** screen, a parent checking conditions one-handed sees one clear action in under ten seconds: moving our morning walk from 8 AM to 12 PM cuts our modeled outdoor exposure proxy by 60 percent, from 80 to 32 micrograms-hours per cubic meter — while **School pickup stays at 1:30 PM**."

---

### Scene 2 — Safe Walk Preview, Dismiss, Apply & Forecast Tab (`0:28 – 1:05`)
* **Mobile Screen:** `Dispatch` tab → `Forecast` tab.
* **On-Screen Navigation:**
  1. Tap **Preview change →**; pause 1 second on the dashed highlight over the **`12P` (`64`)** bar below.
  2. Tap **Dismiss preview** → re-tap **Preview change →** → tap **Apply change** (`Current plan impact: 80 → 32 µg·h/m³`).
  3. Tap **Forecast** in the bottom navigation bar. Scroll slowly down the expanded **Modeled PM₂.₅ (µg/m³)** & **Modelled US AQI** table.
* **Voiceover:**
  > "Nothing changes behind your back. Tapping **Preview change** lets you inspect the shifted slot right on the hourly PM2.5 chart, dismiss it, or tap **Apply change** to commit it to today's plan. Moving to the **Forecast** tab in our bottom navigation expands the full hourly PM2.5 and Modelled US AQI table — keeping regional resolution and baseline-versus-applied roles transparent."

---

### Scene 3 — Routine Tab, Locked Pickup & Live Input Typing (`1:05 – 1:48`)
* **Mobile Screen:** `Routine` tab.
* **On-Screen Navigation:**
  1. Tap **Routine** in the bottom navigation bar. Point out **Outdoor walk (`Applied`)**, **Commute (`2.08 → 0.24 kg CO₂`)**, and **School pickup (`1:30–2:00 PM` · `Locked`)**.
  2. On **Commute**, tap **Preview change** → **Apply change** (`1.84 kg lower`). Point out **Undo** works independently on Walk vs. Commute while **School pickup** stays locked.
  3. Tap **Edit commute distance & modes** to expand the form.
  4. Tap inside **Car one-way distance (km)**, clear `8`, and **type `12` live on screen**. Pause 1.5 seconds so **`3.12 → 0.36 kg CO₂`** is clearly readable!
* **Voiceover:**
  > "Next, on the **Routine** tab, all three blocks sit in one ledger. Notice **School pickup at 1:30 PM** is marked **Locked** — it is a hard constraint that is never moved. Below it, switching our 8-kilometer solo petrol car commute to intracity bus cuts round-trip emissions from 2.08 to 0.24 kilograms of CO2, and walk and commute edits undo independently. Let's test live calculation: I'll open **Edit commute distance & modes**, clear 8, and type **12** kilometers live — and immediately the CO2 comparison recalculates from 3.12 to 0.36 kilograms."

---

### Scene 4 — At Home & Dynamic GenAI Proof (`1:48 – 2:42`)
* **Mobile Screen:** `At Home` tab.
* **On-Screen Navigation:**
  1. Tap **At Home** in the bottom navigation bar. Point to **"Run vented kitchen exhaust"**.
  2. Scroll slightly down to **Grounded plan summary**. Tap **Prompt & fact bundle sent to Gemini** FIRST so judges see the live structured JSON (`factBundle`).
  3. Tap **Explain my plan**. Pause as **`GEMINI BRIEF (GEMINI-3.5-FLASH-LITE)`** loads ranked reasons and `evidenceIds` (`ev_walk_proxy`, `ev_commute_co2`, `ev_indoor_exhaust`).
  4. **Prove GenAI is dynamic:** Scroll back slightly and uncheck **Outdoor-vented kitchen exhaust available** — point out the indoor heading immediately becomes **"Skip indoor smoke and cover pans"** and the JSON updates `reduce_indoor_combustion`. Tap **Explain my plan** again and pause on the freshly regenerated Gemini explanation!
  5. Briefly tap **Community note & evidence details** to show the private-input-free bulletin.
* **Voiceover:**
  > "Now let's tap **At Home**, where home controls meet **GenAI**. Gemini does not guess exposure numbers or give medical guarantees. Instead, our backend passes this exact **Prompt & fact bundle** of verified domain outputs to **Gemini (`gemini-3.5-flash-lite`)** and validates every returned reason and evidence ID. I'll tap **Explain my plan**… and Gemini ranks our walk shift, commute switch, and kitchen exhaust with exact evidence tags. To prove it responds dynamically to live changes: watch what happens when I uncheck **Outdoor-vented kitchen exhaust available**. The indoor action immediately updates to **Skip indoor smoke and cover pans**, updating our fact bundle live — and tapping **Explain my plan** generates a fresh Gemini brief tailored to that new home setup."

---

### Scene 5 — Live Open-Meteo Data, Caution Guard & Offline Recovery (`2:42 – 3:20`)
* **Mobile Screen:** Header (`Live` + `Delhi` / `Noida`) → `Routine` (`All-day elevated AQI`) → `Dispatch` (`Caution` & `Unavailable`).
* **On-Screen Navigation:**
  1. Tap **Forecast** (or **Dispatch**), then tap **Live** in the top bar and switch city from **Delhi** to **Noida** or **Gurugram** to show the green **`LIVE CAMS`** badge and real-time Open-Meteo hourly numbers.
  2. **Edge Case 1 (High-AQI Caution):** Tap **Demo** → tap **Routine** → open **Customize walk hours, caution & scenarios** → select **All-day elevated AQI** (`high_aqi`) → tap **Dispatch** and pause on the amber **Caution** headline: **"Keep your flexible walk indoors or postpone it."**
  3. **Edge Case 2 (Offline Fallback):** Switch Chrome Network throttling to **Offline** → tap **Live** in the top bar → show **"Live forecast is unavailable right now."** with the one-tap **"Open Delhi demo"** recovery button (and restore Network to **No throttling**).
* **Voiceover:**
  > "Finally, let's test live data and edge cases. Tapping **Live** in the header pulls real-time hourly PM2.5 and Modelled US AQI from Open-Meteo's CAMS model across cities like Delhi, Noida, or Gurugram with full ~45-kilometer caveats. What if air quality stays poor all day? Switching to the **All-day elevated AQI** scenario triggers an honest amber **Caution** state advising to keep the walk indoors instead of recommending an unsafe slot. And if connectivity drops, SaansShift switches cleanly to an **Unavailable** banner with one-tap demo recovery — while Gemini falls back gracefully to a grounded **Rules-based brief**. You can try the live app and PWA at the link below. Thanks for watching!"
