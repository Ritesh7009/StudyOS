import { test, expect, type Page } from "@playwright/test";
import { account, store, users } from "./local";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).first();
const dialog = (page: Page) => page.getByRole("dialog");
const save = (page: Page, name: string) =>
  dialog(page).getByRole("button", { name, exact: true }).click();
async function login(page: Page) {
  const person = await account();
  await page.goto("/login");
  await page.locator("input[type=email]").fill(person.email);
  await page.locator("input[type=password]").fill(person.password);
  await page.locator("button[type=submit]").click();
  await expect(page.getByRole("heading", { name: /^Welcome,/ })).toBeVisible();
  return person;
}
const failures = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  failures.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === "127.0.0.1") return route.continue();
    if (u.href === "https://www.youtube.com/iframe_api")
      return route.fulfill({
        contentType: "application/javascript",
        body: `window.YT={Player:class {
        constructor(el,config) {
          this.time=config.playerVars.start;
          el.dataset.start=String(this.time);
          el.textContent="Test player";
          el.onclick=()=>{this.time=82; config.events.onStateChange({data:2})};
          queueMicrotask(()=>config.events.onReady());
        }
        getCurrentTime(){return this.time}
        getPlayerState(){return 2}
        seekTo(t){this.time=t}
        destroy(){}
      }};window.onYouTubeIframeAPIReady();`,
      });
    return route.abort();
  });
});
test.afterEach(async ({ page }) => {
  expect(failures.get(page)).toEqual([]);
});

test("sign in, empty library, create and edit curriculum", async ({ page }) => {
  await login(page);
  await page.goto("/courses");
  await expect(page.getByText("No courses yet")).toBeVisible();
  await button(page, "New course").click();
  await dialog(page).locator("[name=title]").fill("Manual course");
  await save(page, "Create course");
  await save(page, "Edit curriculum");
  await button(page, "Add module").click();
  await dialog(page).locator("[name=title]").fill("Basics");
  await save(page, "Save module");
  await button(page, "Add lesson").click();
  await dialog(page).locator("[name=title]").fill("Manual lesson");
  await save(page, "Save lesson");
  await expect(
    page.getByText("Manual lesson", { exact: true }).first(),
  ).toBeVisible();
  const builder = page.url();
  await button(page, "Course settings").click();
  await dialog(page).locator("[name=title]").fill("Edited course");
  await save(page, "Save changes");
  await button(page, "Actions for module Basics").click();
  await page.getByRole("menuitem", { name: "Edit module" }).click();
  await dialog(page).locator("[name=title]").fill("Edited module");
  await save(page, "Save module");
  await button(page, "Actions for lesson Manual lesson").click();
  await page.getByRole("menuitem", { name: "Edit lesson" }).click();
  await dialog(page).locator("[name=title]").fill("Edited lesson");
  await save(page, "Save lesson");
  await expect(button(page, "Actions for lesson Edited lesson")).toBeVisible();
  await page.getByRole("link", { name: "Preview course" }).click();
  await page.getByRole("link", { name: "Start learning" }).click();
  await button(page, "Mark complete").click();
  await expect(button(page, "Completed")).toBeVisible();
  await page.goto(builder);
  for (const name of ["lesson", "module"]) {
    await button(page, "Actions for " + name + " Edited " + name).click();
    await page.getByRole("menuitem", { name: "Delete " + name }).click();
    await save(page, "Delete " + name);
    await expect(dialog(page)).toHaveCount(0);
  }
  await page.goto("/courses");
  await button(page, "Actions for Edited course").click();
  await page.getByRole("menuitem", { name: "Delete course" }).click();
  await save(page, "Delete course");
  await expect(page.getByText("No courses yet")).toBeVisible();
});

test("authenticated playlist preview, player checkpoint, notes autosave and resume", async ({
  page,
}) => {
  const { uid } = await login(page);
  await page.goto("/courses");
  await button(page, "Import playlist").click();
  await page
    .getByLabel("YouTube playlist URL", { exact: true })
    .fill("https://www.youtube.com/playlist?list=PL1234567890");
  await button(page, "Preview playlist").click();
  await button(page, "Create course (2 lessons)").click();
  await save(page, "Start learning");
  await page
    .getByRole("link", { name: /Lesson 2/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Lesson 2" }).first(),
  ).toBeVisible();
  const target = page.url();
  await page.locator("[data-start]").click();
  const ref = store.doc("users/" + uid);
  await expect
    .poll(async () =>
      (await ref.collection("progress").get()).docs.some(
        (d) => d.data().seconds === 82,
      ),
    )
    .toBe(true);
  await button(page, "New note").click();
  await page.getByLabel("Note title").fill("A timestamp");
  await page.getByLabel("Note content").fill("Important ");
  await button(page, "Add timestamp").click();
  await expect
    .poll(
      async () => (await ref.collection("notes").get()).docs[0]?.data().body,
    )
    .toContain("#t=82");
  await button(page, "Save note").click();
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Resume", exact: true }),
  ).toHaveAttribute("href", new URL(target).pathname);
  await page.keyboard.press("Control+k");
  await dialog(page).getByText("Continue learning", { exact: true }).click();
  await expect(page).toHaveURL(target);
  await expect(page.locator("[data-start]")).toHaveAttribute(
    "data-start",
    "82",
  );
  await button(page, "Bookmark lesson").click();
  await expect(button(page, "Remove bookmark")).toBeVisible();
  await page.goto("/bookmarks");
  await expect(page.getByRole("link", { name: "Lesson 2" })).toHaveAttribute(
    "href",
    new URL(target).pathname,
  );
  await page.goto("/");
  await page.getByRole("link", { name: "Resume lesson" }).click();
  await expect(page).toHaveURL(target);
  await expect(page.locator("[data-start]")).toHaveAttribute(
    "data-start",
    "82",
  );
});
test("planner, practice and revision with JSON download", async ({ page }) => {
  await login(page);
  await page.goto("/planner");
  await button(page, "New task").click();
  await page.getByLabel("Task title").fill("Study functions");
  await save(page, "Save task");
  await expect(page.getByText("Study functions").first()).toBeVisible();
  await page
    .getByRole("checkbox", { name: "Complete Study functions" })
    .check();
  await expect(
    page.getByRole("checkbox", { name: "Complete Study functions" }),
  ).toBeChecked();
  await expect(
    page.getByRole("checkbox", { name: "Complete Study functions" }),
  ).toBeEnabled();
  await page.goto("/practice");
  await button(page, "Add practice").click();
  await dialog(page).locator("[name=kind]").selectOption("True/False");
  await dialog(page).locator("[name=title]").fill("A boolean can be true");
  await save(page, "Save practice item");
  await page.getByRole("radio", { name: "True" }).check();
  await button(page, "Check answer").click();
  await page.getByText("Attempt history (1)").click();
  await expect(page.getByText("Correct answer.").last()).toBeVisible();
  await page.goto("/revision");
  await button(page, "New deck").click();
  await page.getByLabel("Deck title").fill("Deck A");
  await save(page, "Save deck");
  await button(page, "New flashcard").click();
  await dialog(page)
    .locator("[name=deck_id]")
    .selectOption({ label: "Deck A" });
  await dialog(page).locator("[name=front]").fill("Question");
  await dialog(page).locator("[name=back]").fill("Answer");
  await save(page, "Save flashcard");
  await button(page, "Show answer").click();
  await button(page, "Good (3)").click();
  await expect(page.getByText("Session complete")).toBeVisible();
  await page.goto("/settings");
  const pending = page.waitForEvent("download");
  await button(page, "Export personal data (JSON)").click();
  const file = await pending;
  const data = JSON.parse(
    (await import("node:fs")).readFileSync(await file.path(), "utf8"),
  );
  expect(data.practice[0].attempts[0].answer).toBe("True");
  expect(data.card_reviews[0].rating).toBe("good");
  expect(data.tasks[0].done).toBe(true);
  expect(data.tasks[0].title).toBe("Study functions");
});
test("cancel then reauthenticate and delete disposable account", async ({
  page,
}) => {
  const { uid, password } = await login(page);
  await page.goto("/settings");
  await page.getByLabel("Current password").fill(password);
  await button(page, "Delete account").click();
  await page.keyboard.press("Escape");
  expect((await users.getUser(uid)).uid).toBe(uid);
  await page.getByLabel("Current password").fill("wrong-password");
  await button(page, "Delete account").click();
  await save(page, "Verify and delete");
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  expect((await store.doc("users/" + uid).get()).exists).toBe(true);
  await page.keyboard.press("Escape");
  await page.evaluate((id) => {
    localStorage.setItem(
      "currio:note-draft:" + id + ":example",
      "private draft",
    );
    localStorage.setItem("studyos:lastLesson:" + id, "last lesson");
    sessionStorage.setItem("studyos:courses-filters:" + id, "filters");
  }, uid);
  await page.getByLabel("Current password").fill(password);
  await button(page, "Delete account").click();
  await save(page, "Verify and delete");
  await expect(
    page.getByText("Get started", { exact: true }).first(),
  ).toBeVisible();
  expect(
    await page.evaluate(
      (id) =>
        [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter(
          (k) => k.includes(id),
        ),
      uid,
    ),
  ).toEqual([]);
  await expect(users.getUser(uid)).rejects.toMatchObject({
    code: "auth/user-not-found",
  });
  expect((await store.doc("users/" + uid).get()).exists).toBe(false);
});
test("route sweep and responsive widths", async ({ page }) => {
  test.setTimeout(120000);
  await login(page);
  for (const path of [
    "/",
    "/courses",
    "/notes",
    "/paths",
    "/resources",
    "/bookmarks",
    "/practice",
    "/planner",
    "/revision",
    "/analytics",
    "/settings",
    "/help",
    "/demo",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(path + "$"));
    await expect(page.locator("h1,h2").first()).toBeVisible();
    await expect(page.locator(".skeleton,.skel-strip").first()).toBeHidden();
    await expect(page.getByRole("alert")).toHaveCount(0);
    if (path === "/bookmarks")
      await expect(page.getByText(/Bookmark a lesson/)).toBeVisible();
    for (const width of [360, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          path + " @ " + width,
        )
        .toBeLessThanOrEqual(width + 1);
    }
  }
});

test("501 cards, multi-page review, search, deck counts and CSV", async ({
  page,
}) => {
  const { uid } = await login(page);
  const root = store.doc("users/" + uid);
  for (const id of ["a", "b"])
    await root
      .collection("decks")
      .doc(id)
      .set({ ownerId: uid, title: "Deck " + id });
  const writer = store.bulkWriter();
  const writes = Array.from({ length: 501 }, (_, i) =>
    writer.set(root.collection("cards").doc(String(i).padStart(4, "0")), {
      ownerId: uid,
      deckId: i === 500 ? "b" : "a",
      kind: "qa",
      front: i === 500 ? "=Late card" : "Card " + i,
      back: "Answer",
      due_date: i === 500 ? "2020-01-01" : "2099-01-01",
      ease_factor: 2.5,
      repetitions: 0,
      interval: 0,
      lapses: 0,
      suspended: false,
    }),
  );
  await writer.close();
  await Promise.all(writes);
  await page.goto("/revision");
  await expect(page.getByText(/501 cards/)).toBeVisible();
  await expect(page.getByText("=Late card")).toBeVisible();
  const pending = page.waitForEvent("download");
  await button(page, "Export CSV").click();
  const csv = (await import("node:fs")).readFileSync(
    await (await pending).path(),
    "utf8",
  );
  expect(csv.split("\r\n")).toHaveLength(502);
  expect(csv).toContain("'=Late card");
  await button(page, "All Cards").click();
  await button(page, "Show more (50 of 501)").click();
  await expect(page.getByText("Card 94", { exact: true })).toBeVisible();
  await page.getByLabel("Filter by deck").selectOption("b");
  await expect(page.getByText("=Late card")).toBeVisible();
  await expect(page.getByText("Card 94", { exact: true })).toHaveCount(0);
  await page.getByLabel("Search flashcards").fill("nothing matches");
  await expect(page.getByText("No flashcards in this view.")).toBeVisible();
  await button(page, "Due Today").click();
  await expect(page.getByText("=Late card")).toBeVisible();
});

test("public operator details, safe support and local sample organizer", async ({
  page,
}) => {
  await page.goto("/");
  await button(page, "Contact & Feedback").click();
  await expect(dialog(page)).toContainText("Ritesh Kumar Choubey");
  await expect(dialog(page)).toContainText("Never post");
  await expect(
    dialog(page).getByRole("link", { name: "GitHub Issues" }),
  ).toHaveAttribute("href", "https://github.com/Ritesh7009/StudyOS/issues");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Interactive demo" }).first().click();
  await button(page, "Organize a sample playlist").click();
  await page.getByRole("checkbox").first().uncheck();
  await button(page, "Build module and open first lesson").click();
  await expect(page.getByText("My Python module")).toBeVisible();
  await expect(page.getByText(/0 \/ 4 preview lessons/)).toBeVisible();
});

test("missing course and empty bookmarks recover without a render error", async ({
  page,
}) => {
  await login(page);
  await page.goto("/courses/missing/learn/current");
  await expect(page.getByRole("alert")).toContainText("Course not found");
  await page.getByRole("link", { name: "Back to courses" }).click();
  await expect(page.getByText("No courses yet")).toBeVisible();
});

test("resource validation, filter selection, cancellation and bulk deletion", async ({
  page,
}) => {
  await login(page);
  await page.goto("/resources");
  await button(page, "Add resource").click();
  await dialog(page).locator("[name=title]").fill("Reference guide");
  const url = dialog(page).locator("[name=url]");
  await url.fill("javascript:invalid");
  await url.blur();
  await expect(dialog(page).getByRole("alert")).toBeVisible();
  await url.fill("https://example.org/reference");
  await save(page, "Save resource");
  const select = page.getByLabel("Select Reference guide");
  await select.check();
  await button(page, "Filter favorites").click();
  await expect(button(page, "Delete selected")).toHaveCount(0);
  await button(page, "Showing favorites only").click();
  await button(page, "Delete selected").click();
  await page.keyboard.press("Escape");
  await expect(select).toBeChecked();
  await button(page, "Delete selected").click();
  await save(page, "Delete resources");
  await expect(page.getByText(/No matching resources/)).toBeVisible();
});
