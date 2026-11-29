import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { getDelhiFixtureSnapshot } from "../../src/data/fixtures";
import { computeHouseholdPlan } from "../../src/domain/planner";
import { buildRulesBrief } from "../../src/domain/brief";

test.describe("SaansShift redesigned household planner", () => {
  test("verifies layout hierarchy, preview/apply/dismiss/undo, fixed pickup, commute, indoor, brief, fallback, unavailable, keyboard, and a11y", async ({
    page,
  }, testInfo) => {
    const shotDir = testInfo.outputPath("screenshots");
    fs.mkdirSync(shotDir, { recursive: true });

    const response = await page.goto("/");
    expect(response).not.toBeNull();
    const headers = response!.headers();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");

    const isMobile = testInfo.project.name === "mobile";

    // Check PWA manifest and service worker availability
    const manifestRes = await page.request.get("/manifest.webmanifest");
    expect(manifestRes.status()).toBe(200);
    const manifestJson = await manifestRes.json();
    expect(manifestJson.short_name).toBe("SaansShift");
    const swRes = await page.request.get("/sw.js");
    expect(swRes.status()).toBe(200);

    // 1. Compact app bar: brand on left, city + Demo/Live + one status badge on right
    await expect(page.getByRole("heading", { name: "SaansShift" })).toBeVisible();
    await expect(page.getByTestId("data-mode-badge")).toHaveCount(1);
    await expect(page.getByTestId("data-mode-badge")).toContainText("Demo (synthetic)");

    if (isMobile) {
      await expect(page.getByTestId("mobile-bottom-nav")).toBeVisible();
      await expect(page.getByTestId("desktop-nav")).toBeHidden();
    } else {
      await expect(page.getByTestId("desktop-nav")).toBeVisible();
      await expect(page.getByTestId("mobile-bottom-nav")).toBeHidden();
    }

    // 2. Lead recommendation default state
    const leadCard = page.getByTestId("lead-recommendation");
    await expect(leadCard).toContainText("Move your walk to 12:00 PM.");
    await expect(leadCard).toContainText("8:00–8:30 AM → 12:00–12:30 PM");
    await expect(leadCard).toContainText("60% lower modeled outdoor exposure proxy for this walk.");
    await expect(page.getByTestId("lead-metric-line")).toContainText(
      "Suggested impact: 80 → 32 µg·h/m³",
    );
    await expect(leadCard).toContainText("School pickup stays at 1:30 PM");

    // Capture default above-the-fold state
    await page.screenshot({
      path: path.join(shotDir, `${testInfo.project.name}-default.png`),
      fullPage: false,
    });

    // Viewport geometry assertions
    const forecastCard = page.getByTestId("forecast-panel");
    const leadBox = await leadCard.boundingBox();
    const forecastBox = await forecastCard.boundingBox();
    expect(leadBox).not.toBeNull();
    expect(forecastBox).not.toBeNull();

    if (testInfo.project.name === "desktop") {
      // 1440x900: lead recommendation, primary action, and forecast all fit in first viewport
      expect(leadBox!.y + leadBox!.height).toBeLessThanOrEqual(900);
      expect(forecastBox!.y + forecastBox!.height).toBeLessThanOrEqual(900);
      // Larger left column than right forecast column
      expect(leadBox!.width).toBeGreaterThan(forecastBox!.width);
    } else {
      // 390px mobile: recommendation appears before forecast chart, zero horizontal overflow
      expect(leadBox!.y).toBeLessThan(forecastBox!.y);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflow).toBe(false);
    }

    // 3. Preview -> Dismiss -> Preview -> Apply -> Undo (using keyboard on Preview change)
    const previewBtn = leadCard.getByRole("button", { name: /Preview change/ });
    await previewBtn.focus();
    await expect(previewBtn).toBeFocused();
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("walk-state-label")).toContainText("Previewed");
    await expect(page.getByTestId("lead-metric-line")).toContainText(
      "Previewed impact (not yet applied): 80 → 32 µg·h/m³",
    );
    if (!isMobile) {
      await expect(page.getByTestId("timeline-walk-row")).toContainText("Previewed");
      await expect(page.getByTestId("timeline-walk-row")).toContainText(
        "8:00–8:30 AM → 12:00–12:30 PM",
      );
    }

    await leadCard.getByRole("button", { name: "Dismiss preview" }).click();
    await expect(page.getByTestId("walk-state-label")).toContainText("Suggested");

    await leadCard.getByRole("button", { name: /Preview change/ }).click();
    await leadCard.getByRole("button", { name: "Apply change" }).click();

    await expect(page.getByTestId("walk-state-label")).toContainText("Applied");
    await expect(leadCard).toContainText("Walk moved to 12:00 PM.");
    await expect(page.getByTestId("lead-metric-line")).toContainText(
      "Current plan impact: 80 → 32 µg·h/m³",
    );

    if (isMobile) {
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "Routine" }).click();
    }

    // 4. Single routine timeline: commute preview & apply independent of walk, pickup locked
    const pickupRow = page.getByTestId("timeline-pickup-row");
    await expect(pickupRow).toBeVisible();
    await expect(pickupRow).toContainText("Locked");
    await expect(pickupRow).toContainText("1:30–2:00 PM");

    const commuteRow = page.getByTestId("timeline-commute-row");
    await expect(commuteRow).toContainText("2.08 → 0.24 kg CO₂");
    await commuteRow.getByRole("button", { name: "Preview change" }).click();
    await expect(commuteRow).toContainText("Previewed");
    await commuteRow.getByRole("button", { name: "Apply change" }).click();
    await expect(commuteRow).toContainText("Applied");
    await expect(commuteRow).toContainText("1.84 kg lower");

    // Live numeric editing: clear distance and type 12 -> recalculates 3.12 -> 0.36 kg CO2
    await page.getByText("Edit commute distance & modes").click();
    const distanceInput = page.getByLabel("Car one-way distance (km)");
    await distanceInput.fill("");
    await distanceInput.type("12");
    await expect(commuteRow).toContainText("3.12 → 0.36 kg CO₂");
    await distanceInput.fill("");
    await distanceInput.type("8");
    await expect(commuteRow).toContainText("2.08 → 0.24 kg CO₂");

    if (isMobile) {
      await page.screenshot({
        path: path.join(shotDir, "mobile-routine.png"),
        fullPage: false,
      });
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "Dispatch" }).click();
    }

    // Undo walk independently -> commute remains Applied
    await leadCard.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByTestId("walk-state-label")).toContainText("Suggested");
    if (!isMobile) {
      await expect(commuteRow).toContainText("Applied");
    }

    // Re-apply walk for full applied screenshot
    await leadCard.getByRole("button", { name: /Preview change/ }).click();
    await leadCard.getByRole("button", { name: "Apply change" }).click();

    if (isMobile) {
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "At Home" }).click();
    }

    // 5. Indoor action + Explain my plan + Prompt & fact bundle inspection
    await expect(page.getByTestId("primary-indoor-action")).toContainText(
      "Run vented kitchen exhaust",
    );
    await page.getByLabel("Outdoor-vented kitchen exhaust available").uncheck();
    await expect(page.getByTestId("primary-indoor-action")).toContainText(
      "Skip indoor smoke and cover pans",
    );

    await page.getByRole("button", { name: "Explain my plan" }).click();
    await expect(page.getByTestId("brief-output")).toBeVisible();
    await expect(page.getByTestId("generation-mode-badge")).toContainText(
      /Gemini-ranked brief|Rules-based brief/,
    );
    await page.getByTestId("prompt-bundle-disclosure").locator("summary").click();
    await expect(page.getByTestId("prompt-bundle-json")).toBeVisible();

    await page.screenshot({
      path: path.join(shotDir, `${testInfo.project.name}-demo.png`),
      fullPage: true,
    });

    // 6. Verify Rules-based brief fallback in browser
    await page.route("**/api/brief", async (route) => {
      const request = route.request().postDataJSON();
      const plan = computeHouseholdPlan(
        getDelhiFixtureSnapshot(request.fixtureVariant),
        request.inputs,
        request.selection,
        request.dayOffset,
      );
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "ok",
          draftRevision: request.draftRevision,
          planChangedFromDraft: false,
          planChangeNotice: null,
          plan,
          briefResult: {
            generationMode: "rules",
            fallbackReason: "Simulated fallback for test",
            brief: buildRulesBrief(plan.factBundle),
          },
        }),
      });
    });
    await page.getByRole("button", { name: "Explain my plan" }).click();
    await expect(page.getByTestId("generation-mode-badge")).toContainText("Rules-based brief");

    // 7. Mobile Forecast tab check + Accessibility scan (0 serious or critical violations)
    if (isMobile) {
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "Forecast" }).click();
      await expect(page.getByTestId("forecast-panel")).toBeVisible();
      await expect(page.getByTestId("forecast-panel").locator("table")).toBeVisible();
      await page.screenshot({
        path: path.join(shotDir, "mobile-forecast.png"),
        fullPage: false,
      });
    }

    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    const seriousOrCritical = axeResults.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(seriousOrCritical).toEqual([]);

    // 8. Caution scenario via disclosure ("All-day elevated AQI")
    if (isMobile) {
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "Routine" }).click();
    }
    await page.getByText("Customize walk hours, caution & scenarios").click();
    await page.getByLabel("Demo air scenario").selectOption("high_aqi");
    if (isMobile) {
      await page.getByTestId("mobile-bottom-nav").getByRole("button", { name: "Dispatch" }).click();
    }
    await expect(leadCard).toContainText("Keep your flexible walk indoors or postpone it.");
    await expect(page.getByTestId("walk-state-label")).toContainText("Caution");

    // 9. Unavailable live forecast state & recovery to Demo
    await page.route("**/api/air?city=*", async (route) => {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          mode: "unavailable",
          cityId: "delhi",
          cityLabel: "Delhi",
          provider: "Open-Meteo (CAMS Global)",
          resolution: "CAMS ENSEMBLE (~45 km global model grid)",
          fetchedAtMs: null,
          validFromMs: null,
          validToMs: null,
          referenceNowMs: Date.now(),
          version: "unavailable-test",
          reason: "Simulated upstream timeout",
          hourly: [],
        }),
      });
    });

    await page.getByRole("button", { name: "Live", exact: true }).click();
    await expect(leadCard).toContainText("Live forecast is unavailable right now.");
    await expect(page.getByTestId("data-mode-badge")).toContainText("Unavailable");

    await leadCard.getByRole("button", { name: "Open Delhi demo" }).click();
    await expect(page.getByTestId("data-mode-badge")).toContainText("Demo (synthetic)");

    // 10. Methodology route loads cleanly and passes WCAG 2.0 A/AA scan
    await page.goto("/methodology");
    await expect(
      page.getByRole("heading", { name: "Outdoor Exposure Proxy (µg·h/m³)" }),
    ).toBeVisible();
    const methodologyAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(
      methodologyAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious"),
    ).toEqual([]);
  });
});
