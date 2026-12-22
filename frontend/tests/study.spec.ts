import { test, expect, type Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const email = () => crypto.randomUUID() + "@example.com";
async function auth(p: Page) {
  await p.goto("/");
  const user = email();
  await button(p, "Create account").click();
  await p.getByLabel("Name", { exact: true }).fill("Ada");
  await p.getByPlaceholder("you@example.com").fill(user);
  await p.getByPlaceholder("At least 8 characters").fill("browser-test");
  await button(p, "Create account").click();
  await expect(p.getByText("Welcome, Ada")).toBeVisible();
  return user;
}
test("course, controlled playlist, ordering, simulated playback, notes and reauthentication", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.route("https://www.youtube.com/iframe_api", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: `window.YT={Player:class{constructor(el,c){this.n=c.playerVars.start;el.innerText='Simulated player at '+this.n;this.el=el;setTimeout(()=>{c.events.onReady();this.n=42;c.events.onStateChange({data:2})},30)}getCurrentTime(){return this.n}getPlayerState(){return 2}seekTo(t){this.el.innerText='Seek '+t}destroy(){}}};window.onYouTubeIframeAPIReady()`,
    }),
  );
  const user = await auth(p);
  await button(p, "Create course").first().click();
  await p.getByLabel("Course title").fill("Backend basics");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Create course" })
    .click();
  await button(p, "Add module").click();
  await p.getByLabel("Module title").fill("Foundations");
  await button(p, "Save module").click();
  await button(p, "Import playlist").click();
  await p
    .getByLabel("YouTube playlist URL")
    .fill("https://www.youtube.com/playlist?list=PL1234567890");
  await button(p, "Preview playlist").click();
  await p.getByRole("checkbox", { name: /Lesson 3/ }).uncheck();
  await button(p, "Import selected").click();
  await expect(p.getByText("Lesson 1", { exact: true })).toBeVisible();
  await button(p, "Add module").click();
  await p.getByLabel("Module title").fill("Next steps");
  await button(p, "Save module").click();
  await button(p, "Move module up").last().click();
  await expect(p.locator(".module strong").first()).toHaveText("Next steps");
  await p.screenshot({ path: "../docs/builder.png" });
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 880 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
      "Builder " + width,
    ).toBeLessThanOrEqual(width);
  }
  await button(p, "Move lesson down").first().click();
  await expect(p.locator(".module a").first()).toContainText("Lesson 2");
  await p.getByLabel("Select Lesson 1").check();
  await p.getByLabel("Move selected").selectOption({ label: "Next steps" });
  await expect(p.locator(".module").first()).toContainText("Lesson 1");
  await p.getByRole("link", { name: /Lesson 1/ }).click();
  await expect(p.getByText("Simulated player at 0")).toBeVisible();
  await button(p, "My Notes").click();
  await button(p, "New note").click();
  await p.getByPlaceholder("Note title").fill("Lesson insights");
  await button(p, "Add timestamp").click();
  await button(p, "Save note").click();
  await button(p, "00:42").click();
  await expect(p.getByText("Seek 42")).toBeVisible();
  await button(p, "Start study timer").click();
  await p.getByRole("button", { name: /Stop . save/ }).click();
  await expect(button(p, "Start study timer")).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 880 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
      "Learn " + width,
    ).toBeLessThanOrEqual(width);
  }
  await button(p, "Mark complete").click();
  await expect(button(p, "Mark incomplete")).toBeVisible();
  await p.reload();
  await expect(button(p, "Mark incomplete")).toBeVisible();
  await expect(p.getByText("Simulated player at 42")).toBeVisible();
  const url = p.url();
  await button(p, "Back to course").click();
  await expect(p.getByText("50%", { exact: true })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 880 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await button(p, "Sign out").click();
  await p.waitForURL("http://localhost:5174/");
  await expect(button(p, "Sign in")).toBeVisible();
  await p.getByPlaceholder("you@example.com").fill(user);
  await p.getByPlaceholder("Enter your password").fill("browser-test");
  await button(p, "Sign in").click();
  await expect(p.getByText("Welcome back, Ada")).toBeVisible();
  await p.goto(url);
  await expect(button(p, "Mark incomplete")).toBeVisible();
  await button(p, "Back to course").click();
  await button(p, "Sign out").click();
  await p.waitForURL("http://localhost:5174/");
  await expect(button(p, "Sign in")).toBeVisible();
  await auth(p);
  await p.goto(url);
  await expect(p.getByText("Course not found.")).toBeVisible();
  expect(errors).toEqual([]);
});
test("responsive navigation, screenshots and demo path", async ({
  page: p,
}) => {
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.setViewportSize({ width: 1440, height: 900 });
  await p.goto("/");
  await expect(button(p, "Sign in")).toBeVisible();
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: "../docs/sign-in.png" });
  for (const width of [360, 390, 768, 1024, 1920, 1440]) {
    await p.setViewportSize({ width, height: 900 });
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
      "Auth " + width,
    ).toBeLessThanOrEqual(width);
  }
  await button(p, "Explore demo workspace").click();
  await expect(p.getByText("Backend Capstone Project").first()).toBeVisible();
  await p.screenshot({ path: "../docs/overview.png" });
  for (const width of [360, 390, 768, 1024, 1440, 1920]) {
    await p.setViewportSize({ width, height: 880 });
    for (const link of [
      "My Courses",
      "Learning Paths",
      "Resource Library",
      "Study Planner",
      "My Notes",
      "Bookmarks",
      "Analytics",
      "Settings",
      "Help & Documentation",
      "Overview",
    ]) {
      if (width <= 800) await button(p, "Toggle navigation").click();
      await p.getByRole("navigation").getByText(link, { exact: true }).click();
      await expect(p.locator("header.bar .truncate").first()).toHaveText(link);
      if (width <= 800) await expect(p.locator(".sidebar")).toBeHidden();
      await expect(p.locator("main.page")).not.toBeEmpty();
      await expect(p.locator("main.page .skeleton")).toHaveCount(0);
      await expect(p.locator("main.page [role=alert]")).toHaveCount(0);
      expect(
        await p.evaluate(() => document.documentElement.scrollWidth),
        link + " " + width,
      ).toBeLessThanOrEqual(width);
      if (link === "Learning Paths" && width === 1440)
        await p.screenshot({ path: "../docs/path.png" });
    }
  }
  expect(errors).toEqual([]);
});
test("loading and network error", async ({ page: p }) => {
  await p.route("**/auth/refresh", async (r) => {
    await new Promise((res) => setTimeout(res, 500));
    await r.fulfill({ status: 401, json: { detail: "Session expired." } });
  });
  await p.goto("/");
  await expect(p.locator(".skeleton")).toBeVisible();
  await p.route("**/auth/login", (r) => r.abort());
  await p.getByPlaceholder("you@example.com").fill(email());
  await p.getByPlaceholder("Enter your password").fill("browser-test");
  await button(p, "Sign in").click();
  await expect(p.getByRole("alert")).toBeVisible();
});
test("keyboard sorting, manual video, path, offline notes and logout cleanup", async ({
  page: p,
  context,
}) => {
  await auth(p);
  await button(p, "Add video").click();
  await button(p, "Manual mode").click();
  await p.getByLabel("YouTube video URL").fill("https://youtu.be/abcdefghijk");
  await p.getByLabel("Lesson title").fill("Manual reference");
  await p.getByLabel("New course title").fill("My course");
  await p
    .getByRole("dialog")
    .getByRole("button", { name: "Add video" })
    .click();
  await button(p, "Add lesson").click();
  await p.getByLabel("Lesson title").fill("Read me");
  await button(p, "Save lesson").click();
  await expect(p.locator(".module a").last()).toContainText("Read me");
  await button(p, "Drag Read me").focus();
  await p.keyboard.press("Space");
  await expect(button(p, "Drag Read me")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await p.evaluate(
    () =>
      new Promise((res) =>
        requestAnimationFrame(() => requestAnimationFrame(res)),
      ),
  );
  await p.keyboard.press("ArrowUp");
  await expect(p.locator(".sort").filter({ hasText: "Read me" })).toHaveCSS(
    "transform",
    /matrix/,
  );
  await p.evaluate(
    () =>
      new Promise((res) =>
        requestAnimationFrame(() => requestAnimationFrame(res)),
      ),
  );
  await p.keyboard.press("Space");
  await expect(p.locator(".module a").first()).toContainText("Read me");
  await button(p, "Undo order").click();
  await expect(p.locator(".module a").first()).toContainText(
    "Manual reference",
  );
  await p.getByText("Learning Paths", { exact: true }).first().click();
  await button(p, "New path").click();
  await p.getByLabel("Path title").fill("My roadmap");
  await p.getByLabel("Add course").selectOption({ label: "My course" });
  await button(p, "Save path").click();
  await expect(p.getByText("My roadmap")).toBeVisible();
  await p.getByRole("navigation").getByText("My Notes").click();
  await button(p, "New note").click();
  await p.getByPlaceholder("Note title").fill("Offline test");
  await p.getByLabel("Note content").fill("First version");
  await button(p, "Save note").click();
  await button(p, "Save for offline use").click();
  await context.setOffline(true);
  await p.getByRole("textbox", { name: "Offline test" }).fill("Second version");
  await context.setOffline(false);
  await expect(p.getByText("Second version")).toBeVisible();
  await button(p, "Sign out").click();
  await expect(button(p, "Sign in")).toBeVisible();
  expect(
    await p.evaluate(() =>
      Object.keys(localStorage).some((k) => k.startsWith("note:")),
    ),
  ).toBeFalsy();
});
