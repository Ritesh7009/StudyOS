import { expect, test } from "@playwright/test";

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`startup waits for the first screen and respects ${reducedMotion} motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    let releaseLanding!: () => void;
    const landingGate = new Promise<void>((resolve) => {
      releaseLanding = resolve;
    });
    await page.route("**/assets/Landing-*.js", async (route) => {
      await landingGate;
      await route.continue();
    });

    const curtain = page.locator(".app-boot-curtain");
    try {
      await page.goto("/", { waitUntil: "domcontentloaded" });
      await expect(page.getByRole("status", { name: "Loading Currio" })).toBeVisible();
      await expect(curtain).toContainText("Loading your workspace");
      await expect(page.getByRole("heading", { name: "Turn curiosity into curriculum." })).toHaveCount(0);

      await curtain.evaluate((node) => {
        const openingClip = getComputedStyle(node).clipPath;
        function trackReveal() {
          if (!node.isConnected) return;
          if (openingClip !== getComputedStyle(node).clipPath) {
            document.documentElement.dataset.startupCurveObserved = "true";
          }
          requestAnimationFrame(trackReveal);
        }
        requestAnimationFrame(trackReveal);
      });
    } finally {
      releaseLanding();
    }

    await expect(page.getByRole("heading", { name: "Turn curiosity into curriculum." })).toBeVisible();
    await expect(curtain).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-startup-curve-observed")).toBe(
      reducedMotion === "reduce" ? null : "true",
    );
    await page.locator(".lp-hero").getByRole("link", { name: "Try a sample course" }).click();
    await expect(page.getByText("Interactive demo", { exact: true })).toBeVisible();
    await expect(curtain).toHaveCount(0);
  });
}
