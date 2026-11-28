import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "@/data/fixtures";
import { computeHouseholdPlan } from "@/domain/planner";
import { generateGroundedBrief } from "@/server/gemini";

async function main() {
  const cases = [
    {
      name: "general",
      snap: getDelhiFixtureSnapshot("oracle"),
      inputs: DEFAULT_HOUSEHOLD_INPUTS,
      sel: {
        applyWalkShift: true,
        selectedCommuteMode: "bus" as const,
        selectedIndoorActionId: null,
      },
    },
    {
      name: "extra_caution",
      snap: getDelhiFixtureSnapshot("oracle"),
      inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, preference: "extra_caution" as const },
      sel: {
        applyWalkShift: true,
        selectedCommuteMode: "bus" as const,
        selectedIndoorActionId: null,
      },
    },
    {
      name: "no_exhaust",
      snap: getDelhiFixtureSnapshot("oracle"),
      inputs: { ...DEFAULT_HOUSEHOLD_INPUTS, hasVentedExhaust: false },
      sel: {
        applyWalkShift: true,
        selectedCommuteMode: "car" as const,
        selectedIndoorActionId: null,
      },
    },
    {
      name: "fixed_high_aqi",
      snap: getDelhiFixtureSnapshot("high_aqi"),
      inputs: DEFAULT_HOUSEHOLD_INPUTS,
      sel: {
        applyWalkShift: true,
        selectedCommuteMode: "bus" as const,
        selectedIndoorActionId: null,
      },
    },
  ];

  for (const c of cases) {
    const plan = computeHouseholdPlan(c.snap, c.inputs, c.sel);
    const res = await generateGroundedBrief(plan.factBundle);
    console.log(
      JSON.stringify({
        case: c.name,
        generationMode: res.generationMode,
        modelId: res.modelId ?? null,
        actionOrder: res.brief.actionOrder,
        firstExplanation: res.brief.reasons[0]?.explanation ?? null,
        fallbackReason: res.fallbackReason ?? null,
      }),
    );
  }
}

void main();
