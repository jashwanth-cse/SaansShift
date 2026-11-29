/** Community-note preview derived from the reviewed plan and labeled data mode. */
import { formatMinRangeAsIst } from "@/domain/time";
import { formatProxyIntOrDec, formatRounded } from "@/domain/format";
import type {
  CommuteComparison,
  ExposureComparison,
  ForecastSnapshot,
  HouseholdInputs,
  IndoorAction,
} from "@/domain/types";

/**
 * Generates a reviewable neighborhood bulletin with the selected routine and estimates.
 */
export function buildCommunityNote(
  snapshot: ForecastSnapshot,
  inputs: HouseholdInputs,
  dayOffset: 0 | 1,
  exposure: ExposureComparison,
  commute: CommuteComparison,
  primaryIndoorAction: IndoorAction,
): string {
  const headerTag =
    snapshot.mode === "fixture"
      ? "[Demo scenario — synthetic Delhi winter data]"
      : `[${snapshot.cityLabel} — ${
          snapshot.mode === "fresh" ? "Live" : snapshot.mode === "stale" ? "Stale" : "Unavailable"
        } CAMS regional forecast]`;

  const lines: string[] = [`SaansShift Neighbourhood Note ${headerTag}`];

  if (exposure.status === "comparable" && exposure.candidate && exposure.baselineProxy !== null) {
    const baseRange = formatMinRangeAsIst(
      exposure.baselineStartMin,
      inputs.walkDurationMin,
      dayOffset,
    );
    const candRange = formatMinRangeAsIst(
      exposure.candidate.startMin,
      inputs.walkDurationMin,
      dayOffset,
    );
    if (exposure.cautionPrimaryIndoor) {
      lines.push(
        `• Outdoor routines: Modeled PM2.5 drops between ${baseRange} and ${candRange}, but modeled US AQI is ${exposure.candidate.hasMissingAqi ? "incomplete" : "elevated"} for ${inputs.preference === "extra_caution" ? "extra-caution" : "general"} guidance—prefer indoor or postponed flexible walks.`,
      );
    } else {
      lines.push(
        `• Outdoor timing: Moving a flexible ${inputs.walkDurationMin}-min walk from ${baseRange} to ${candRange} shifts modeled exposure proxy from ${formatProxyIntOrDec(exposure.baselineProxy)} to ${formatProxyIntOrDec(exposure.candidate.proxyUgHm3)} ug*h/m3 (${Math.round(exposure.percentLower ?? 0)}% lower), while fixed commitments stay unchanged.`,
      );
    }
  } else {
    lines.push(`• Outdoor timing: ${exposure.reason}`);
  }

  if (commute.recommendedEstimate && commute.recommendedEstimate.roundTripKgCo2 !== null) {
    const diff = commute.baselineKgCo2 - commute.recommendedEstimate.roundTripKgCo2;
    if (diff > 0) {
      lines.push(
        `• Commute option: Choosing ${commute.recommendedEstimate.label.toLowerCase()} over a petrol hatchback cuts modeled direct trip CO2 from ${formatRounded(commute.baselineKgCo2, 2)} to ${formatRounded(commute.recommendedEstimate.roundTripKgCo2, 2)} kg CO2 per traveler.`,
      );
    }
  }

  lines.push(`• Indoors: ${primaryIndoorAction.title}.`);
  lines.push(
    "Note: Regional ~45 km CAMS model data & India GHG illustrative factors; check official CPCB AQI and local advisories. Review before sharing; this note includes the selected routine and estimates.",
  );

  return lines.join("\n");
}
