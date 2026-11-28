# Draft LinkedIn Build-in-Public Post

Built **SaansShift** for PromptWars Challenge 06 — a no-login household air quality planner for severe urban smog days.

Instead of another city-wide AQI gauge, SaansShift starts from real family constraints: keep fixed commitments like school pickup locked, preview moving a flexible walk to a lower-PM₂.₅ hour, compare round-trip commute CO₂ independently, and adapt indoor smoke-reduction actions to whether a kitchen has outdoor-vented exhaust.

**One build decision:**
We kept all exposure (`µg·h/m³`), commute (`kg CO₂`), and caution math (`Modelled US AQI ≥ 101`) in deterministic TypeScript domain code and constrained Gemini to act as a **grounded decision editor** over a bounded fact bundle. If a model response invents a number, crosses evidence scopes, or times out, a strict validator rejects it and serves an identically grounded rules-based brief with a transparent mode badge.

**One demo finding:**
In the labeled Delhi winter scenario, shifting a 30-minute morning walk (`08:00–08:30 IST`) to `12:00–12:30 IST` without moving school pickup (`13:30–14:00 IST`) drops the modeled PM₂.₅-time proxy from **80 to 32 µg·h/m³** (60% lower), while switching an 8 km solo hatchback commute to an intracity bus reduces direct operating trip emissions from **2.08 to 0.24 kg CO₂** per traveler.

Live app: https://saansshift-248987376812.asia-south1.run.app
Source code: `<ADD_REPO_URL>`

#PromptWars #BuildInPublic #Antigravity #Gemini #AirQuality #CleanTech
