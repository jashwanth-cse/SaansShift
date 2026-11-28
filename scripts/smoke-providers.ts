import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import { fetchCityForecast } from "@/server/forecast";
import { generateGroundedBrief } from "@/server/gemini";

async function main() {
  console.log("--- 1. Live Open-Meteo CAMS Global smoke test (Delhi) ---");
  const snapshot = await fetchCityForecast("delhi", { bypassFreshCache: true });
  console.log({
    mode: snapshot.mode,
    cityId: snapshot.cityId,
    provider: snapshot.provider,
    hourlyCount: snapshot.hourly.length,
    firstHour: snapshot.hourly[0] ?? null,
    reason: snapshot.reason ?? null,
  });

  if (snapshot.mode !== "fresh" || snapshot.hourly.length === 0) {
    process.exitCode = 1;
  }

  console.log("--- 2. Grounded brief smoke test (Delhi fixture fact bundle) ---");
  const plan = computeHouseholdPlan(
    getDelhiFixtureSnapshot("oracle"),
    DEFAULT_HOUSEHOLD_INPUTS,
    { applyWalkShift: true, selectedCommuteMode: "bus", selectedIndoorActionId: null },
  );

  const briefRes = await generateGroundedBrief(plan.factBundle);
  console.log({
    generationMode: briefRes.generationMode,
    modelId: briefRes.modelId ?? null,
    fallbackReason: briefRes.fallbackReason ?? null,
    actionOrder: briefRes.brief.actionOrder,
    reasonCount: briefRes.brief.reasons.length,
  });
}

void main();
