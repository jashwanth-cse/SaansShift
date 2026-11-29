import { expect, test, type Page } from "@playwright/test";

/** Wait for the installed worker to own the current document without forcing an online reload. */
async function waitForOfflineShell(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return;
    await new Promise<void>((resolve) => {
      navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), { once: true });
    });
  });
}

test.describe("real service worker lifecycle", () => {
  test("hydrates the first offline reload, keeps API failures explicit, and recovers online", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("data-mode-badge")).toContainText("Demo (synthetic)");
    await waitForOfflineShell(page);

    // Isolate the worker's Cache Storage from Chrome's separate HTTP memory/disk cache.
    const browserCache = await context.newCDPSession(page);
    await browserCache.send("Network.clearBrowserCache");
    await browserCache.detach();

    // This is the first offline reload: the worker must have acquired the initial scripts,
    // even though those requests preceded its installation on the initial page visit.
    await context.setOffline(true);
    await page.reload();
    const lead = page.getByTestId("lead-recommendation");
    await lead.getByRole("button", { name: /Preview change/ }).click();
    await lead.getByRole("button", { name: "Apply change" }).click();
    await expect(page.getByTestId("lead-metric-line")).toContainText(
      "Current plan impact: 80 → 32 µg·h/m³",
    );

    await page.getByRole("button", { name: "Live", exact: true }).click();
    await expect(page.getByTestId("data-mode-badge")).toContainText("Unavailable");
    await expect(lead).toContainText("Live forecast is unavailable right now.");
    await lead.getByRole("button", { name: "Open Delhi demo" }).click();
    await expect(page.getByTestId("data-mode-badge")).toContainText("Demo (synthetic)");

    await page.goto("/methodology");
    await expect(
      page.getByRole("heading", { name: "Outdoor Exposure Proxy (µg·h/m³)" }),
    ).toBeVisible();
    await context.setOffline(false);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "SaansShift" })).toBeVisible();
    const health = await page.evaluate(async () => (await fetch("/api/health")).ok);
    expect(health).toBe(true);
  });

  test("never caches API responses and only removes its own obsolete shell caches on update", async ({
    page,
    context,
  }) => {
    await page.goto("/");
    await waitForOfflineShell(page);
    await page.evaluate(async () => {
      await fetch("/api/health");
      await caches.open("saansshift-shell-obsolete-test");
      await caches.open("unrelated-application-cache");
      await navigator.serviceWorker.register("/sw.js?lifecycle-test=updated", { scope: "/" });
    });
    await expect
      .poll(async () =>
        page.evaluate(() => ({
          url: navigator.serviceWorker.controller?.scriptURL ?? "",
          state: navigator.serviceWorker.controller?.state ?? "",
        })),
      )
      .toEqual(
        expect.objectContaining({
          url: expect.stringContaining("lifecycle-test=updated"),
          state: "activated",
        }),
      );

    const cacheState = await page.evaluate(async () => ({
      names: await caches.keys(),
      apiCached: Boolean(await caches.match("/api/health")),
    }));
    expect(cacheState.names).not.toContain("saansshift-shell-obsolete-test");
    expect(cacheState.names).toContain("unrelated-application-cache");
    expect(cacheState.apiCached).toBe(false);

    await context.setOffline(true);
    const offlineApi = await page.evaluate(async () => {
      try {
        await fetch("/api/health");
        return "unexpected cached success";
      } catch (error) {
        return error instanceof TypeError ? "network unavailable" : "unexpected failure";
      }
    });
    expect(offlineApi).toBe("network unavailable");
    await page.reload();
    const lead = page.getByTestId("lead-recommendation");
    await lead.getByRole("button", { name: /Preview change/ }).click();
    await expect(page.getByTestId("walk-state-label")).toContainText("Previewed");
  });
});
