import { expect, test } from "@playwright/test";

const words = ["Discover", "Organize", "Learn", "Practice", "Remember"];

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`startup shows readable words and respects ${reducedMotion} motion`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.addInitScript(() => {
      const seen = new Set<string>();
      function sampleWord() {
        const frame = document.querySelector(".startup-word-window");
        if (frame) {
          const bounds = frame.getBoundingClientRect();
          const middle = bounds.top + bounds.height / 2;
          const visible = [...frame.querySelectorAll(".startup-word-list > span")].find((word) => {
            const rect = word.getBoundingClientRect();
            return rect.top <= middle && middle < rect.bottom;
          });
          if (visible?.textContent) seen.add(visible.textContent);
          document.documentElement.dataset.startupWordsSeen = [...seen].join(",");
        }
        if (frame || !seen.size) requestAnimationFrame(sampleWord);
      }
      requestAnimationFrame(sampleWord);
    });

    let releaseBundle!: () => void;
    let releaseLanding!: () => void;
    const bundleGate = new Promise<void>((resolve) => { releaseBundle = resolve; });
    const landingGate = new Promise<void>((resolve) => { releaseLanding = resolve; });
    await page.route("**/assets/index-*.js", async (route) => {
      await bundleGate;
      await route.continue();
    });
    await page.route("**/assets/Landing-*.js", async (route) => {
      await landingGate;
      await route.continue();
    });

    const curtain = page.locator(".app-boot-curtain");
    const heading = page.getByRole("heading", { name: "Turn curiosity into curriculum." });
    try {
      await page.goto("/", { waitUntil: "commit" });
      await expect(curtain).toBeVisible();
      await expect(curtain).toHaveCSS("background-color", "rgb(13, 13, 16)");
      await expect(curtain.locator(".startup-word-list > span")).toHaveText(words);
      releaseBundle();
      await expect(curtain).not.toContainText("Currio");
      await expect(heading).toHaveCount(0);
      await expect(page.locator("html")).toHaveAttribute(
        "data-startup-words-seen",
        reducedMotion === "reduce" ? "Discover" : words.join(","),
      );

      await curtain.evaluate((node) => {
        const initialTop = node.getBoundingClientRect().top;
        function trackReveal() {
          if (!node.isConnected) return;
          if (node.getBoundingClientRect().top < initialTop) {
            const duration = node.getAnimations()[0]?.effect?.getTiming().duration;
            document.documentElement.dataset.startupCurveDuration = String(duration);
          }
          requestAnimationFrame(trackReveal);
        }
        requestAnimationFrame(trackReveal);
      });
    } finally {
      releaseBundle();
      releaseLanding();
    }

    await expect(heading).toBeVisible();
    await expect(curtain).toHaveCount(0);
    expect(await page.locator("html").getAttribute("data-startup-curve-duration")).toBe(
      reducedMotion === "reduce" ? null : "720",
    );
    await page.locator(".lp-hero").getByRole("link", { name: "Try a sample course" }).click();
    await expect(page.getByText("Interactive demo", { exact: true })).toBeVisible();
    await expect(curtain).toHaveCount(0);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`sign-in and restored sessions reveal the ${theme} workspace with contrasting words`, async ({ page }) => {
    const { account } = await import("./local");
    const person = await account();
    await page.addInitScript((mode) => { localStorage.theme = mode; }, theme);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("/login");
    const curtain = page.locator(".app-boot-curtain");
    await expect(curtain).toHaveCount(0);
    await page.locator("input[type=email]").fill(person.email);
    await page.locator("input[type=password]").fill(person.password);
    await page.locator("button[type=submit]").click();

    const background = theme === "light" ? "rgb(13, 13, 16)" : "rgb(250, 250, 250)";
    const text = theme === "light" ? "rgb(250, 250, 250)" : "rgb(24, 24, 27)";
    for (const visit of ["login", "reload"]) {
      if (visit === "reload") await page.reload({ waitUntil: "domcontentloaded" });
      await expect(curtain).toBeVisible();
      await expect(curtain).toHaveCSS("background-color", background);
      await expect(curtain).toHaveCSS("color", text);
      await expect(curtain.locator(".startup-word-list > span")).toHaveText(words);
      const finalWordHold = await curtain.locator(".startup-word-list").evaluate((list) => {
        const effect = list.getAnimations()[0]?.effect as KeyframeEffect;
        const finalWord = effect.getKeyframes().at(-2)!;
        return effect.getComputedTiming().activeDuration * (1 - finalWord.computedOffset);
      });
      expect(finalWordHold).toBeCloseTo(220);
      await expect(curtain).toHaveCount(0);
      await expect(page.getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Late session),/ })).toBeVisible();
    }
  });
}
