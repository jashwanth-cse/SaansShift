import { expect, test } from "@playwright/test";

test("static CSP permits hydration but blocks unauthorized inline scripts", async ({ page }) => {
  const response = await page.goto("/");
  const policy = response!.headers()["content-security-policy"]!;
  const scripts = policy.split(";").find((part) => part.trim().startsWith("script-src"))!;
  expect(scripts).toContain("sha256-");
  expect(scripts).not.toContain("unsafe-inline");
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = 'document.documentElement.dataset.injected = "yes"';
    document.body.append(script);
  });
  await expect(page.locator("html")).not.toHaveAttribute("data-injected", "yes");
  const lead = page.getByTestId("lead-recommendation");
  await lead.getByRole("button", { name: /Preview change/ }).click();
  await lead.getByRole("button", { name: "Apply change" }).click();
  await expect(lead).toContainText("Walk moved to 12:00 PM.");
});
