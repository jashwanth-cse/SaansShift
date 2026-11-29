import type { SourceRef } from "@/domain/types";

/** Primary environmental, health-guidance, and transport-factor reference catalog. */
export const SOURCES: Record<string, SourceRef> = {
  open_meteo: {
    id: "open_meteo",
    title: "Open-Meteo Air Quality API (CAMS Global)",
    organization: "Open-Meteo & Copernicus Atmosphere Monitoring Service (CAMS)",
    url: "https://open-meteo.com/en/docs/air-quality-api",
    scopeNote:
      "CAMS ENSEMBLE global forecast (~45 km grid resolution). Model-derived regional estimate; does not represent street-level, indoor, or local sensor measurements.",
  },
  open_meteo_terms: {
    id: "open_meteo_terms",
    title: "Open-Meteo Attribution & Terms",
    organization: "Open-Meteo",
    url: "https://open-meteo.com/en/terms",
    scopeNote: "Free non-commercial/educational API attribution requirements.",
  },
  cpcb_aqi: {
    id: "cpcb_aqi",
    title: "CPCB National Air Quality Index Methodology",
    organization: "Central Pollution Control Board (India)",
    url: "https://cpcb.nic.in/displaypdf.php?id=bmF0aW9uYWwtYWlyLXF1YWxpdHktaW5kZXgvQWJvdXRfQVFJLnBkZg%3D%3D",
    scopeNote:
      "Official Indian National AQI uses different sub-index breakpoints and 24-hour averaging windows; never equate provider Modelled US AQI with CPCB AQI.",
  },
  airnow_aqi: {
    id: "airnow_aqi",
    title: "U.S. AQI Basics and Categories",
    organization: "U.S. EPA AirNow",
    url: "https://www.airnow.gov/aqi/aqi-basics/",
    scopeNote:
      "Reference for US AQI breakpoints (>50 Moderate, >=101 Unhealthy for Sensitive Groups). Used strictly as conservative product caution guards.",
  },
  who_personal: {
    id: "who_personal",
    title: "Air pollution: personal interventions and risk communication",
    organization: "World Health Organization (WHO)",
    url: "https://www.who.int/news-room/questions-and-answers/item/air-pollution-personal-interventions-and-risk-communication",
    scopeNote:
      "Personal interventions and public advisories; local official advisories always take precedence over planner comparisons.",
  },
  epa_indoor_pm: {
    id: "epa_indoor_pm",
    title: "Sources of Indoor Particulate Matter (PM)",
    organization: "U.S. Environmental Protection Agency (EPA)",
    url: "https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm",
    scopeNote:
      "Basis for indoor source-control guidance (vented cooking exhaust, reducing indoor combustion, portable particle filtration).",
  },
  india_ghg: {
    id: "india_ghg",
    title: "India GHG Program — Road Transport Technical Paper (Summary Tables)",
    organization: "WRI India / CII / TERI (India GHG Program)",
    url: "https://indiaghgp.org/sites/default/files/Road%20Transport%20Technical%20Paper.pdf",
    scopeNote:
      "Historical illustrative direct operating factors: petrol hatchback (<1,400 cc baseline) 0.130 kg CO2/vehicle-km; intracity bus (excluding BRTS & intercity) 0.015161 kg CO2/passenger-km.",
  },
};

/** Ordered list of all cited methodology and attribution sources. */
export const SOURCE_LIST: SourceRef[] = Object.values(SOURCES);
