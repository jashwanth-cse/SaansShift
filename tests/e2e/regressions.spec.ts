import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_HOUSEHOLD_INPUTS, getDelhiFixtureSnapshot } from "../../src/data/fixtures";
import { computeHouseholdPlan } from "../../src/domain/planner";
import { buildRulesBrief } from "../../src/domain/brief";
import type { ForecastSnapshot } from "../../src/domain/types";

test.use({ serviceWorkers: "block" });

const selection = {
  applyWalkShift: false,
  selectedCommuteMode: "car" as const,
  selectedIndoorActionId: null,
};

/** Navigate the mobile sections while leaving desktop's simultaneous sections intact. */
async function showSection(page: Page, name: string) {
  const navigation = page.getByTestId("mobile-bottom-nav");
  if (await navigation.isVisible())
    await navigation.getByRole("button", { name, exact: true }).click();
}

function briefResponse(snapshot = getDelhiFixtureSnapshot(), draftRevision = 1) {
  const plan = computeHouseholdPlan(snapshot, DEFAULT_HOUSEHOLD_INPUTS, selection, 0);
  return {
    status: "plan_changed",
    draftRevision,
    planChangedFromDraft: true,
    planChangeNotice: "Forecast refreshed for this plan.",
    plan,
    briefResult: {
      generationMode: "rules",
      brief: buildRulesBrief(plan.factBundle),
    },
  };
}

test("editing while a brief is pending restores the button and discards the late response", async ({
  page,
}) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requested!: () => void;
  const requestStarted = new Promise<void>((resolve) => {
    requested = resolve;
  });
  await page.route("**/api/brief", async (route) => {
    requested();
    await held;
    await route.fulfill({ json: briefResponse() });
  });
  await page.goto("/");
  await showSection(page, "At Home");
  await page.getByRole("button", { name: "Explain my plan" }).click();
  await requestStarted;
  await expect(page.getByRole("button", { name: "Explaining…" })).toBeDisabled();
  await page.getByLabel("Outdoor-vented kitchen exhaust available").uncheck();
  await expect(page.getByRole("button", { name: "Explain my plan" })).toBeEnabled();
  const responseReceived = page.waitForResponse("**/api/brief");
  release();
  await responseReceived;
  await expect(page.getByTestId("brief-output")).toHaveCount(0);
  await expect(page.getByTestId("primary-indoor-action")).toContainText("Skip indoor smoke");
});

test("a refreshed live brief replaces hourly readings together with their provenance", async ({
  page,
}) => {
  const snapshot: ForecastSnapshot = {
    ...getDelhiFixtureSnapshot(),
    mode: "fresh",
    version: "live-original",
  };
  const refreshed: ForecastSnapshot = {
    ...snapshot,
    version: "live-refreshed",
    hourly: snapshot.hourly.map((point) => ({
      ...point,
      pm25: point.pm25 === null ? null : point.pm25 * 2,
    })),
  };
  await page.route("**/api/air?city=*", (route) => route.fulfill({ json: snapshot }));
  await page.route("**/api/brief", (route) =>
    route.fulfill({
      json: briefResponse(refreshed, route.request().postDataJSON().draftRevision),
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await expect(page.getByTestId("lead-metric-line")).toContainText("80 → 32");
  await showSection(page, "At Home");
  await page.getByRole("button", { name: "Explain my plan" }).click();
  await expect(page.getByTestId("brief-output")).toBeVisible();
  await showSection(page, "Dispatch");
  await expect(page.getByTestId("lead-metric-line")).toContainText("160 → 64");
  await expect(page.getByTestId("data-mode-badge")).toHaveText("Live CAMS");
});

test("malformed persisted fields recover to a usable default plan", async ({ page }) => {
  await page.addInitScript(
    ({ inputs, selected }) => {
      localStorage.setItem(
        "saansshift.draft.v1",
        JSON.stringify({
          version: 1,
          mode: "fixture",
          fixtureVariant: "oracle",
          cityId: "delhi",
          dayOffset: 0,
          inputs: { ...inputs, availableModes: null },
          selection: selected,
        }),
      );
    },
    { inputs: DEFAULT_HOUSEHOLD_INPUTS, selected: selection },
  );
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  await page.goto("/");
  await expect(page.getByTestId("lead-metric-line")).toContainText("80 → 32");
  await page
    .getByTestId("lead-recommendation")
    .getByRole("button", { name: /Preview change/ })
    .click();
  await expect(page.getByTestId("walk-state-label")).toHaveText("Previewed");
  expect(failures).toEqual([]);
});

test("malformed forecast fields show unavailable without crashing the planner", async ({
  page,
}) => {
  await page.route("**/api/air?city=*", (route) =>
    route.fulfill({ json: { cityId: "delhi", hourly: null } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await expect(page.getByTestId("data-mode-badge")).toHaveText("Unavailable");
  await expect(page.getByTestId("lead-recommendation")).toContainText("response was invalid");
  await page
    .getByTestId("lead-recommendation")
    .getByRole("button", { name: "Open Delhi demo" })
    .click();
  await expect(page.getByTestId("lead-metric-line")).toContainText("80 → 32");
});

test("evidence dialog contains keyboard focus and returns it to its trigger", async ({ page }) => {
  await page.goto("/");
  await showSection(page, "At Home");
  const trigger = page.getByRole("button", { name: "Inspect fact bundle" });
  await trigger.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("skip navigation targets the active mobile section and form controls meet touch sizing", async ({
  page,
}, testInfo) => {
  await page.goto("/");
  await showSection(page, "Routine");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.locator(testInfo.project.name === "mobile" ? "#routine" : "#dispatch"),
  ).toBeFocused();
  await page.getByText("Edit commute distance & modes", { exact: true }).click();
  await page.getByText("Customize walk hours, caution & scenarios", { exact: true }).click();
  if (testInfo.project.name === "mobile") {
    const heights = await page
      .locator(".field input, .field select")
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
    expect(heights.every((height) => height >= 44)).toBe(true);
  }
});

test("every planner section and the evidence dialog pass all WCAG 2.2 AA automated rules", async ({
  page,
}) => {
  await page.goto("/");
  for (const section of ["Dispatch", "Forecast", "Routine", "At Home"]) {
    await showSection(page, section);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations, `${section} accessibility violations`).toEqual([]);
  }
  await page.getByRole("button", { name: "Inspect fact bundle" }).click();
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
});

for (const scenario of [
  {
    name: "missing baseline reading",
    fixtureVariant: "missing_hour",
    inputs: { walkStartMin: 720 },
  },
  {
    name: "elevated AQI without a qualifying improvement",
    fixtureVariant: "high_aqi",
    inputs: { walkStartMin: 720, walkWindowStartMin: 720, walkWindowEndMin: 750 },
  },
]) {
  test(`caution remains primary with ${scenario.name}`, async ({ page }) => {
    await page.addInitScript(
      ({ savedScenario, inputs, selected }) => {
        localStorage.setItem(
          "saansshift.draft.v1",
          JSON.stringify({
            version: 1,
            mode: "fixture",
            fixtureVariant: savedScenario.fixtureVariant,
            cityId: "delhi",
            dayOffset: 0,
            inputs: { ...inputs, ...savedScenario.inputs },
            selection: selected,
          }),
        );
      },
      { savedScenario: scenario, inputs: DEFAULT_HOUSEHOLD_INPUTS, selected: selection },
    );
    await page.goto("/");
    const lead = page.getByTestId("lead-recommendation");
    await expect(lead).toContainText("Keep your flexible walk indoors or postpone it.");
    await expect(lead).not.toContainText("Keep your walk at");
    await expect(lead.getByRole("button", { name: /Apply change|Preview change/ })).toHaveCount(0);
    await showSection(page, "Routine");
    await expect(page.getByTestId("timeline-pickup-row")).toContainText("1:30–2:00 PM");
  });
}

test("malformed explanation payload shows a retryable error and preserves the planner", async ({
  page,
}) => {
  await page.route("**/api/brief", (route) =>
    route.fulfill({
      json: {
        ...briefResponse(),
        briefResult: { generationMode: "rules", brief: { actionOrder: [], reasons: null } },
      },
    }),
  );
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await showSection(page, "At Home");
  await page.getByRole("button", { name: "Explain my plan" }).click();
  await expect(page.getByTestId("brief-card").getByRole("alert")).toContainText(
    "Could not generate an explanation",
  );
  await expect(page.getByRole("button", { name: "Explain my plan" })).toBeEnabled();
  await expect(page.getByTestId("brief-output")).toHaveCount(0);
  await page.getByLabel("Outdoor-vented kitchen exhaust available").uncheck();
  await expect(page.getByTestId("primary-indoor-action")).toContainText("Skip indoor smoke");
  await page.getByText("Community note & evidence details", { exact: true }).click();
  await expect(
    page.getByText("Includes routine times and modeled estimates.", { exact: false }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("switching to Live displays Loading forecast without flashing Unavailable before failure", async ({
  page,
}) => {
  let rejectAir!: () => void;
  const airHeld = new Promise<void>((resolve) => {
    rejectAir = resolve;
  });
  let airRequested!: () => void;
  const airRequestStarted = new Promise<void>((resolve) => {
    airRequested = resolve;
  });

  await page.route("**/api/air?city=*", async (route) => {
    airRequested();
    await airHeld;
    await route.fulfill({
      status: 503,
      json: {
        ...getDelhiFixtureSnapshot("oracle"),
        mode: "unavailable",
        hourly: [],
        reason: "Upstream live forecast unreachable.",
      },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Live", exact: true }).click();
  await airRequestStarted;

  await expect(page.getByTestId("data-mode-badge")).toHaveText("Loading forecast");
  await expect(page.getByTestId("lead-recommendation")).toContainText("Loading live forecast");
  await expect(page.getByTestId("unavailable-banner")).toHaveCount(0);

  rejectAir();
  await expect(page.getByTestId("data-mode-badge")).toHaveText("Unavailable");
  await expect(page.getByTestId("unavailable-banner")).toBeVisible();
});
