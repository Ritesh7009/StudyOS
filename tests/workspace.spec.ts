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
  await expect(page.getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Late session),/ })).toBeVisible();
  return person;
}
const failures = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  failures.set(page, errors);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", async (route) => {
    const u = new URL(route.request().url());
    if (
      process.env.TEST_PLAYER === "1" &&
      test.info().title.startsWith("Live iframe") &&
      u.protocol === "https:" &&
      /(^|\.)(youtube\.com|ytimg\.com|googlevideo\.com|gstatic\.com|ggpht\.com|youtubei\.googleapis\.com)$/.test(
        u.hostname,
      )
    )
      return route.continue();
    if (u.hostname === "apis.google.com" && process.env.TEST_GAPI === "1")
      return route.continue();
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
  await page.keyboard.press("Escape");
  await button(page, "Keep editing").click();
  await expect(dialog(page).locator("[name=title]")).toHaveValue(
    "Manual course",
  );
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
  await button(page, "Close").click();
  await button(page, "Keep editing").click();
  await save(page, "Save changes");
  await button(page, "Actions for module Basics").click();
  await page.getByRole("menuitem", { name: "Edit module", exact: true }).click();
  await dialog(page).locator("[name=title]").fill("Edited module");
  await button(page, "Close").click();
  await button(page, "Keep editing").click();
  await save(page, "Save module");
  await button(page, "Actions for lesson Manual lesson").click();
  await page.getByRole("menuitem", { name: "Edit lesson", exact: true }).click();
  await dialog(page).locator("[name=title]").fill("Edited lesson");
  await button(page, "Close").click();
  await button(page, "Keep editing").click();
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
  await page.getByRole("menuitem", { name: "Delete course", exact: true }).click();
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
  await button(page, "Next").click();
  await button(page, "Next").click();
  await button(page, "Create course (2 lessons)").click();
  await save(page, "Open first lesson");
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
  await page.getByRole("tab", { name: "Data & Privacy" }).click();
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
  expect(Array.isArray(data.mistakes)).toBe(true);
  expect(Array.isArray(data.feedback)).toBe(true);
});
test("cancel then reauthenticate and delete disposable account", async ({
  page,
}) => {
  const { uid, password } = await login(page);
  await page.goto("/settings");
  await page.getByRole("tab", { name: "Data & Privacy" }).click();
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
    localStorage.setItem("currio:note-draft:other:keep", "untouched");
    localStorage.setItem("studyos:lastLesson:" + id, "last lesson");
    sessionStorage.setItem("studyos:courses-filters:" + id, "filters");
  }, uid);
  await page.getByLabel("Current password").fill(password);
  await button(page, "Delete account").click();
  await save(page, "Verify and delete");
  await expect(
    page.getByRole("heading", {
      name: "Turn curiosity into curriculum.",
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Sign in", exact: true }),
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
  await page.goto("/courses");
  await expect(page).toHaveURL(/\/login/);
  expect(await page.evaluate(() => localStorage.getItem("currio:note-draft:other:keep"))).toBe("untouched");
  await expect(users.getUser(uid)).rejects.toMatchObject({
    code: "auth/user-not-found",
  });
  expect((await store.doc("users/" + uid).get()).exists).toBe(false);
});
test("route sweep and responsive widths", async ({ page }) => {
  test.setTimeout(210000);
  await page.emulateMedia({reducedMotion:"reduce"});
  await login(page);
  for (const path of [
    "/",
    "/courses",
    "/notes",
    "/paths",
    "/library",
    "/resources",
    "/bookmarks",
    "/practice",
    "/mistakes",
    "/planner",
    "/quick-study",
    "/revision",
    "/analytics",
    "/feedback",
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
    for (const theme of ["light","dark"]) {
      await page.evaluate(mode=>document.documentElement.classList.toggle("light",mode==="light"),theme);
      for (const width of [
      320, 360, 375, 390, 430, 768, 1024, 1280, 1366, 1440, 1920,
    ]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => document.fonts.ready);
      expect
        .soft(
          await page.evaluate(() => document.documentElement.scrollWidth),
          theme + " " + path + " @ " + width,
        )
        .toBeLessThanOrEqual(width + 1);
        if (process.env.CURRIO_VISUAL && ((theme==="light" && width===1280) || (theme==="dark" && width===390))) {
          await page.screenshot({path:`/tmp/c3-shots/${theme}-${path.slice(1)||"home"}.png`});
        }
      }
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
      front: i === 500 ? "=Late card" : i === 499 ? "  +1+2" : "Card " + i,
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
  await button(page, "Import or export flashcards").click();
  await page.getByRole("menuitem", { name: "Export CSV", exact: true }).click();
  const csv = (await import("node:fs")).readFileSync(
    await (await pending).path(),
    "utf8",
  );
  expect(csv.split("\r\n")).toHaveLength(502);
  expect(csv).toContain("'=Late card");
  expect(csv).toContain("'  +1+2");
  await page.getByRole("tab", { name: "All Cards", exact: true }).click();
  await button(page, "Show more (50 of 501)").click();
  await expect(page.getByText("Card 94", { exact: true })).toBeVisible();
  await page.getByLabel("Filter by deck").selectOption("b");
  await expect(page.getByText("=Late card")).toBeVisible();
  await expect(page.getByText("Card 94", { exact: true })).toHaveCount(0);
  await page.getByLabel("Search flashcards").fill("nothing matches");
  await expect(page.getByText("No flashcards in this view.")).toBeVisible();
  await page.getByRole("tab", { name: "Due Today", exact: true }).click();
  await expect(page.getByText("=Late card")).toBeVisible();
});

test("public operator details, safe support and local sample organizer", async ({
  page,
}) => {
  await page.goto("/");
  const contactBtn = button(page, "Contact");
  await contactBtn.click();
  await expect(dialog(page)).toContainText("Ritesh Kumar Choubey");
  await expect(dialog(page)).toContainText("Never post");
  const trackerLink = dialog(page).getByRole("link", {
    name: "Currio issue tracker on GitHub",
  });
  await expect(trackerLink).toHaveAttribute(
    "href",
    "https://github.com/Ritesh7009/StudyOS/issues",
  );
  await expect(trackerLink).toHaveAttribute("target", "_blank");
  await expect(trackerLink).toHaveAttribute("rel", "noopener noreferrer");
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await expect(contactBtn).toBeFocused();
  await button(page, "Video editing").click();
  await page.getByRole("link", { name: "Try a sample course" }).first().click();
  await button(page, "Organize playlist").click();
  await page.getByRole("checkbox").first().uncheck();
  await button(page, "Build module and open first lesson").click();
  await expect(page.getByText("My video editing module")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Blend two shots" }),
  ).toBeVisible();
  await expect(page.getByText("Trim your clips")).toHaveCount(0);
  await expect(page.getByText("0 of 4 completed")).toBeVisible();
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

test("explicit quiz answer, dirty form cancellation, editing and validation", async ({
  page,
}) => {
  await login(page);
  await page.goto("/practice");
  await button(page, "Add practice").click();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  await button(page, "Add practice").click();
  await dialog(page).locator("[name=kind]").selectOption("Multiple choice");
  const title = dialog(page).locator("[name=title]");
  await title.fill("Choose the second option");
  const options = dialog(page).locator("[name=options_raw]");
  await options.fill("First\nSecond");
  const answer = dialog(page).locator("[name=correct_answer]");
  await expect(answer).toHaveValue("");
  await expect(button(page, "Save practice item")).toBeDisabled();
  await answer.selectOption("Second");
  await options.fill("First\nFirst");
  await expect(answer).toHaveValue("");
  await expect(button(page, "Save practice item")).toBeDisabled();
  await options.fill("First\nSecond");
  await answer.selectOption("Second");
  await page.keyboard.press("Escape");
  await button(page, "Keep editing").click();
  await expect(title).toHaveValue("Choose the second option");
  await save(page, "Save practice item");
  await button(page, "Edit practice").click();
  await expect(answer).toHaveValue("Second");
  await options.fill("Second\nThird");
  await expect(answer).toHaveValue("Second");
  await button(page, "Close").click();
  await button(page, "Discard changes").click();
  await expect(dialog(page)).toHaveCount(0);
  await page.goto("/planner");
  const capacity = page.getByRole("region", { name: "Today's capacity" });
  await expect(capacity.getByText("0 min of 1h scheduled", { exact: true })).toBeVisible();
  await expect(page.getByText("Loading your daily target…")).toHaveCount(0);
  await button(page, "New task").click();
  await page.getByLabel("Task title").fill("Draft");
  await button(page, "Close").click();
  await button(page, "Keep editing").click();
  await page.getByLabel("Task title").fill("");
  await button(page, "Close").click();
  await expect(dialog(page)).toHaveCount(0);
});

const widths = [320, 375, 390, 430, 768, 1024, 1280, 1440, 1920];
async function checkLayout(page: Page, name: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
    });
    const over = await page.evaluate(() =>
      [
        document.documentElement,
        ...document.querySelectorAll(
          ".studio-main,.lesson,.study-pane,.page,.modal",
        ),
      ]
        .map((el) => [el.className, el.scrollWidth - el.clientWidth])
        .filter(([, d]) => Number(d) > 2),
    );
    expect.soft(over, name + " @ " + width).toEqual([]);
    if ([375, 1440].includes(width))
      await page.screenshot({
        path: test.info().outputPath(name + "-" + width + ".png"),
      });
  }
}
test("large playlist subset, module splits, library layouts and study panels", async ({
  page,
}) => {
  test.setTimeout(120000);
  const user = await login(page);
  await page.setViewportSize({ width: 375, height: 850 });
  await page.getByRole("link", { name: "Import course" }).click();
  await page.getByRole("button", { name: /YouTube playlist/ }).click();
  await page
    .getByLabel("YouTube playlist URL", { exact: true })
    .fill("https://www.youtube.com/playlist?list=PLcurrioLarge01");
  await button(page, "Preview playlist").click();
  await expect(page.locator("footer")).toContainText("120 selected");
  await checkLayout(page, "select");
  await page.setViewportSize({ width: 375, height: 850 });
  await button(page, "Deselect all").click();
  await page.getByLabel("Range end").fill("9");
  await button(page, "Check").click();
  await button(page, "Next").click();
  await button(page, "Divide into multiple modules").click();
  await page.getByLabel("Number of modules").fill("4");
  await button(page, "Equal modules").click();
  await page.getByLabel("Module 1 title").fill("Foundations");
  await checkLayout(page, "organize");
  await page.setViewportSize({ width: 375, height: 850 });
  await button(page, "Next").click();
  await expect(page.getByText(/4 modules · 9 lessons/)).toBeVisible();
  await button(page, "Back").click();
  await expect(page.getByLabel("Module 1 title")).toHaveValue("Foundations");
  await button(page, "Next").click();
  await button(page, "Create course (9 lessons)").click();
  await save(page, "Edit curriculum");
  await expect(page.locator(".module")).toHaveCount(4);
  const root = store.doc("users/" + user.uid);
  const course = (await root.collection("courses").get()).docs[0];
  expect(course.data().playlistThumbnail).toContain("i.ytimg.com");
  expect((await course.ref.collection("lessons").get()).size).toBe(9);
  await checkLayout(page, "builder");
  await button(page, "Move module down").click();
  await expect(button(page, "Undo order")).toBeEnabled();
  await button(page, "Undo order").click();
  await expect(button(page, "Redo order")).toBeEnabled();
  await page.goto("/courses");
  await button(page, "Grid view").click();
  await expect(page.locator(".course-card")).toBeVisible();
  await checkLayout(page, "grid");
  await button(page, "List view").click();
  await checkLayout(page, "list");
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Start learning", exact: true }),
  ).toBeVisible();
  await checkLayout(page, "overview");
  await page.getByRole("link", { name: "Start learning", exact: true }).click();
  await expect(page.locator("[data-start]")).toBeVisible();
  await checkLayout(page, "player");
  const duration = page.locator(".lesson-nav-dur").first();
  await expect(duration).toBeVisible();
  expect(await duration.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe(
    "nowrap",
  );
  await page.getByRole("tab", { name: "Notes" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Practice" })).toBeFocused();
  await page.keyboard.press("f");
  await expect(page.locator(".outline")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(duration).toBeVisible();
  await page.setViewportSize({ width: 320, height: 740 });
  await button(page, "Toggle outline").click();
  await expect(duration).toBeVisible();
  await page.getByLabel("Search lessons").fill("lecture 8");
  await expect(page.locator(".lesson-nav-row")).toHaveCount(1);
  await page.locator(".lesson-nav-row").click();
  await expect(page.locator(".lesson h1")).toContainText("lecture 8");
});

test("templates, navigation, theme persistence and CSV import", async ({
  page,
}) => {
  await login(page);
  await page.goto("/paths");
  await page.getByLabel("Roadmap template").selectOption({ label: "DevOps" });
  await button(page, "Customize template").click();
  await expect(dialog(page).locator("[name=title]")).toHaveValue("DevOps");
  await save(page, "Save path");
  await expect(
    page.getByRole("heading", { name: "Linux and networking" }),
  ).toBeVisible();
  await page.keyboard.press("Control+k");
  await dialog(page).getByText("Toggle light/dark theme").click();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Linux and networking" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/light/);
  await page.keyboard.press("Control+k");
  await dialog(page).getByText("Toggle light/dark theme").click();
  await expect(page.locator("html")).not.toHaveClass(/light/);
  await page.goto("/revision");
  await button(page, "New deck").click();
  await page.getByLabel("Deck title").fill("Test deck");
  await save(page, "Save deck");
  await page.locator("input[type=file]").setInputFiles({
    name: "cards.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Front,Back\nWhat?,Answer\nWhat?,Answer"),
  });
  await dialog(page).locator("select").selectOption({ label: "Test deck" });
  await save(page, "Import cards");
  await expect(page.getByText("What?", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Spaced repetition · 1 due today · 1 card · 1 deck", { exact: true }),
  ).toBeVisible();
});

if (process.env.TEST_GAPI === "1")
  test("Google provider sign-in through Firebase Auth emulator persists on reload", async ({
    page,
  }) => {
    await page.goto("/login");
    const popup = page.waitForEvent("popup", { timeout: 10000 });
    await button(page, "Continue with Google").click();
    const idp = await popup;
    // The emulator renders the account button before attaching the form listener.
    await idp.waitForLoadState("load");
    await expect(idp.locator(".provider-name").first()).toHaveText(/Google.com/i);
    await idp.getByRole("button", { name: /Add new account/i }).click();
    await idp
      .locator("#email-input")
      .first()
      .fill("learner-" + crypto.randomUUID() + "@example.test");
    await idp.locator("#sign-in").click();
    await expect(dialog(page)).toHaveAccessibleName("Set up your workspace");
    await save(page, "Skip for now");
    await expect(page.getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Late session),/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Late session),/ })).toBeVisible();
  });

async function startDemo(page: Page) {
  const user = await login(page);
  await page.goto("/courses");
  await button(page, "Import playlist").click();
  await page
    .getByLabel("YouTube playlist URL", { exact: true })
    .fill("https://www.youtube.com/playlist?list=PLplayerDemo01");
  await button(page, "Preview playlist").click();
  await button(page, "Next").click();
  await button(page, "Next").click();
  await button(page, "Create course (1 lesson)").click();
  await save(page, "Open first lesson");
  await expect(button(page, "Start study timer")).toBeVisible();
  return store.doc("users/" + user.uid);
}

test("timer pauses across reload, saves once and excludes breaks", async ({
  page,
}) => {
  const root = await startDemo(page);
  await page.clock.install();
  await button(page, "Start study timer").click();
  await page.clock.fastForward(4500);
  await button(page, "Pause timer").click();
  const paused = await page.getByRole("timer").innerText();
  await page.reload();
  await expect(button(page, "Resume timer")).toBeVisible();
  await page.clock.fastForward(10000);
  await expect(page.getByRole("timer")).toHaveText(paused);
  await button(page, "Resume timer").click();
  await page.clock.fastForward(2000);
  await button(page, "Stop & save").click();
  await expect(button(page, "Start break")).toBeVisible();
  await page.getByLabel("Interval minutes").fill("1");
  await button(page, "Start break").click();
  await page.clock.fastForward(61000);
  await expect(page.getByText("Break complete")).toBeVisible();
  await button(page, "End break").click();
  const sessions = await root.collection("sessions").get();
  expect(sessions.size).toBe(1);
  expect(sessions.docs[0].data().seconds).toBeGreaterThanOrEqual(6);
  expect(sessions.docs[0].data().seconds).toBeLessThan(15);
});

if (process.env.TEST_PLAYER === "1")
  test("Live iframe playback with a disposable emulator account", async ({
    page,
  }) => {
    const root = await startDemo(page);
    const player = page.locator(".player iframe");
    await expect(player).toBeVisible({ timeout: 20000 });
    const frame = page.frameLocator(".player iframe");
    await frame
      .getByRole("button", { name: "Play video", exact: true })
      .click();
    await expect
      .poll(
        () =>
          frame
            .locator("video")
            .evaluate((video: HTMLVideoElement) =>
              Math.floor(video.currentTime),
            ),
        { timeout: 20000 },
      )
      .toBeGreaterThan(3);
    await player.click();
    await expect
      .poll(
        async () =>
          (await root.collection("progress").get()).docs[0]?.data().seconds,
      )
      .toBeGreaterThan(2);
    await page.reload();
    await expect(player).toHaveAttribute("src", /[?&]start=[1-9]/);
  });

test("phone navigation, focus return and abandoned manual imports", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await login(page);
  const toggle = button(page, "Toggle sidebar");
  await toggle.click();
  const drawer = page.getByRole("complementary", {
    name: "Primary navigation",
  });
  await expect(drawer.getByRole("link", { name: "Currio home" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await drawer.getByRole("link", { name: "Learn" }).click();
  await expect(drawer).toBeHidden();
  await button(page, "Import playlist").click();
  await button(page, "Back").click();
  await page.getByRole("button", { name: /Multiple playlists/ }).click();
  await button(page, "Manual link entry").click();
  await page.getByLabel("Lesson title").fill("Lesson draft");
  await button(page, "Back").click();
  await page.getByRole("button", { name: /Multiple playlists/ }).click();
  await expect(page.getByLabel("Lesson title")).toHaveValue("Lesson draft");
  await page.getByLabel("Lesson title").clear();
  await page.locator(".studio header button").first().click();
  await expect(page).toHaveURL(/\/courses$/);
});

test("phone coding drafts survive reload and reset only after confirmation", async ({
  page,
}) => {
  const user = await login(page);
  await page.goto("/practice");
  await button(page, "Add practice").click();
  await dialog(page).locator("[name=kind]").selectOption("Coding exercise");
  await dialog(page).locator("[name=title]").fill("Add numbers");
  await dialog(page).locator("[name=starter_code]").fill("a = 1");
  await save(page, "Save practice item");
  const items = store.collection("users/" + user.uid + "/practice");
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  for (const [width, height] of [
    [320, 780],
    [360, 800],
    [390, 844],
    [412, 915],
    [768, 1024],
  ] as const) {
    await page.setViewportSize({ width, height });
    const editor = page.getByLabel("Code editor for Add numbers");
    await editor.fill("a = 3");
    await expect(page.getByText("Draft on this device")).toBeVisible();
    await page.reload();
    await expect(editor).toHaveValue("a = 3");
    await button(page, "Save draft").click();
    await expect(page.getByText("Code draft saved")).toBeVisible();
    const reset = button(page, "Reset");
    await reset.scrollIntoViewIfNeeded();
    if (await nav.isVisible()) {
      const resetBox = await reset.boundingBox();
      const navBox = await nav.boundingBox();
      expect(
        Boolean(resetBox && navBox && resetBox.y + resetBox.height <= navBox.y + 1),
        `Reset button must sit above mobile bottom nav at ${width}x${height}`,
      ).toBe(true);
    }
    await reset.click();
    await page.keyboard.press("Escape");
    await expect(editor).toHaveValue("a = 3");
    await reset.click();
    await save(page, "Reset draft");
    await expect(editor).toHaveValue("a = 1");
    await expect
      .poll(async () => (await items.get()).docs[0].data().draft_code)
      .toBe("a = 1");
    await page.reload();
    await expect(editor).toHaveValue("a = 1");
  }
});

test("routine editor previews and persists a weekday schedule, and reminder panel opens",async ({page})=>{
  const {uid}=await login(page);
  await page.goto("/planner");
  await button(page,"Study routines").click();
  await button(page,"New routine").click();
  const form=dialog(page);
  await form.getByLabel("Routine title").fill("DSA weekday block");
  await form.getByLabel("Starts on",{exact:true}).fill("2030-01-07");
  await form.getByLabel("Preview from").fill("2030-01-07");
  await form.getByLabel("Start time").fill("09:00");
  await form.getByLabel("Study minutes").fill("120");
  await form.getByLabel("Timezone").fill("Asia/Kolkata");
  await button(page,"Preview next 14 days").click();
  await expect(form.getByText("10 new appointment(s) · 0 already planned")).toBeVisible();
  await button(page,"Save routine and schedule").click();
  await expect(form.getByText("DSA weekday block",{exact:true})).toBeVisible();
  const root=store.doc("users/"+uid);
  await expect.poll(async()=> (await root.collection("tasks").get()).size).toBe(10);
  await button(page,"Close").click();
  await button(page,"Study reminders").click();
  await expect(dialog(page).getByRole("heading",{name:"Next 24 hours"})).toBeVisible();
  await expect(dialog(page).getByText("No timed study blocks in the next 24 hours.")).toBeVisible();
});


test("landing preview stays usable at mobile, tablet and desktop widths", async ({ page }) => {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { name: "Turn curiosity into curriculum." })).toBeVisible();
  for (const width of [320, 360, 390, 412, 768, 1024, 1366, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const mobile = width <= 820;
    if (mobile) {
      await button(page, "Open menu").click();
      await expect(button(page, "Close menu")).toHaveAttribute("aria-expanded", "true");
    }
    const header = page.getByRole("banner");
    const signIn = header.getByRole("link", { name: "Sign in", exact: true });
    await expect(signIn).toBeVisible();
    await expect(signIn).toHaveAttribute("href", "/login");
    await expect(header.getByRole("link", { name: "Import a playlist" })).toBeVisible();
    if (mobile) {
      await button(page, "Close menu").click();
      await expect(button(page, "Open menu")).toHaveAttribute("aria-expanded", "false");
      await expect(signIn).toHaveCount(0);
    }
    await button(page, "Video editing").click();
    await expect(page.locator(".lp-frame-note time")).toHaveText("02:18");
    const blend = page.locator(".lp-frame-outline").getByRole("button", { name: /Blend two shots/ });
    await blend.click();
    await expect(blend).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".lp-frame-note time")).toHaveText("06:42");
    await button(page, "Photography").click();
    await expect(page.locator(".lp-frame-note time")).toHaveText("02:05");
    await button(page, "Mathematics").click();
    await expect(page.locator(".lp-frame-note time")).toHaveText("03:40");
    await button(page, "Python").click();
    for (const [title, time] of [
      ["Functions and type hints", "04:12"],
      ["Lazy generators", "11:05"],
      ["Context managers", "08:14"],
    ]) {
      const lesson = page.locator(".lp-frame-outline").getByRole("button", { name: new RegExp(title) });
      await lesson.click();
      await expect(lesson).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".lp-frame-note time")).toHaveText(time);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
    }
  }
  await page.getByRole("tab", { name: "Plan & remember" }).click();
  const sampleCard = page.locator(".lp-stack-front .flip-inner");
  await sampleCard.click();
  await expect(page.getByText("Rate recall below to advance")).toBeVisible();
  await sampleCard.click();
  await expect(page.getByText("Click card to flip")).toBeVisible();
  await button(page, "Toggle theme").click();
  await button(page, "Toggle theme").click();
  await page.getByRole("link", { name: "Try a sample course", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Python foundations" })).toBeVisible();
  await page.getByRole("link", { name: "Currio home" }).click();
  await expect(page).toHaveURL(/\/welcome$/);
});

test("signed-in users can inspect the public page without losing their workspace", async ({ page }) => {
  await login(page);
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { name: "Turn curiosity into curriculum." })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign in", exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Open workspace", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: /^(Good (morning|afternoon|evening)|Late session),/ })).toBeVisible();
});

test("Mistake Notebook persists CRUD, resolve/reopen, and flashcard creation", async ({ page }) => {
  const { uid } = await login(page);
  const root = store.doc("users/" + uid);
  await page.goto("/mistakes");
  await expect(page.getByRole("heading", { name: "Mistake Notebook" })).toBeVisible();
  await button(page, "Add mistake").click();
  await dialog(page).locator("[name=title]").fill("Two Sum duplicate index");
  await dialog(page).locator("[name=topic]").fill("Arrays");
  await dialog(page).locator("[name=explanation]").fill("Store value to index after checking complement.");
  await save(page, "Add mistake");
  await expect(page.getByText("Two Sum duplicate index")).toBeVisible();
  await button(page, "Flashcard").click();
  await expect(page.getByText("Flashcard added to Revision")).toBeVisible();
  await button(page, "Mark resolved").click();
  await expect(page.getByText("Mistake marked resolved")).toBeVisible();
  await expect
    .poll(async () => (await root.collection("mistakes").get()).docs[0]?.data().resolved)
    .toBe(true);
  await page.getByLabel("Filter mistake status").selectOption("resolved");
  await expect(page.getByText("Two Sum duplicate index")).toBeVisible();
  await button(page, "Reopen").click();
  await expect(page.getByText("Mistake reopened")).toBeVisible();
  await expect
    .poll(async () => (await root.collection("mistakes").get()).docs[0]?.data().resolved)
    .toBe(false);
  await page.reload();
  await expect(page.getByLabel("Filter mistake status")).toHaveValue("unresolved");
  await expect(page.getByText("Two Sum duplicate index")).toBeVisible();
  expect((await root.collection("mistakes").get()).size).toBe(1);
  expect((await root.collection("cards").get()).size).toBe(1);
});

test("Send feedback sends directly via API, sanitizes route, keeps consent unchecked, and writes no Firestore docs", async ({ page }) => {
  const { uid } = await login(page);
  const col = store.collection("users/" + uid + "/feedback");
  const capturedBodies: Array<Record<string, unknown>> = [];
  let attempt = 0;

  await page.route("**/api/v1/feedback/status", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ enabled: true, configured: true }),
    });
  });
  await page.route("**/api/v1/feedback", async (route) => {
    attempt++;
    capturedBodies.push(route.request().postDataJSON() as Record<string, unknown>);
    if (attempt <= 2) {
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ detail: "Temporary provider failure.", ref: "ERR12345" }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true, ref: "ABCD1234" }),
    });
  });

  await page.goto("/feedback");
  await expect(page.getByRole("heading", { name: "Help improve Currio" })).toBeVisible();
  await expect(page.getByText("Record issue")).toHaveCount(0);
  await expect(page.getByText("My reports")).toHaveCount(0);

  const form = page.locator("form.fb-form");
  const allowContact = form.getByRole("checkbox", { name: /You can contact me/i });
  const includeDiag = form.getByRole("checkbox", { name: /Include minimal diagnostic info/i });
  const titleInput = form.getByRole("textbox", { name: /^Short title/i });
  const routeInput = form.getByRole("textbox", { name: /^Affected route/i });
  const descInput = form.getByRole("textbox", { name: /^Description/i });

  await expect(allowContact).not.toBeChecked();
  await expect(includeDiag).not.toBeChecked();

  // Client-side validation rejects too-short input before hitting the network
  await titleInput.fill("Hi");
  await descInput.fill("Short");
  await form.getByRole("button", { name: "Send feedback", exact: true }).click();
  await expect(form.getByRole("alert")).toContainText("short title between 3 and 120 characters");
  expect(attempt).toBe(0);

  await titleInput.fill("Timer alignment check");
  await routeInput.fill("/practice?token=secret#section");
  await descInput.fill("Check spacing at 320px width carefully.");
  await form.getByRole("button", { name: "Send feedback", exact: true }).click();

  // Failure retains entered text for retry
  await expect(form.getByRole("alert")).toContainText("Temporary provider failure");
  await expect(titleInput).toHaveValue("Timer alignment check");

  await expect(descInput).toHaveValue("Check spacing at 320px width carefully.");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await form.getByRole("button", { name: "Copy feedback" }).first().click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Timer alignment check");
  expect(copied).not.toContain("token=secret");
  expect(attempt).toBe(1);

  // Retry of unchanged content keeps the exact same submissionId and submittedAt
  await form.getByRole("button", { name: "Send feedback", exact: true }).click();
  await expect.poll(() => capturedBodies.length).toBe(2);
  expect(capturedBodies[1].submissionId).toBe(capturedBodies[0].submissionId);
  expect(capturedBodies[1].submittedAt).toBe(capturedBodies[0].submittedAt);

  // Editing text creates a new submissionId and then succeeds
  await titleInput.fill("Timer alignment check updated");
  await form.getByRole("button", { name: "Send feedback", exact: true }).click();
  await expect(page.getByText("Thanks! Your feedback has been submitted successfully.")).toBeVisible();
  await expect(page.getByText(/ABCD1234/)).toBeVisible();
  await expect(titleInput).toHaveValue("");
  await expect(descInput).toHaveValue("");

  const finalBody = capturedBodies[2];
  expect(finalBody.submissionId).not.toBe(capturedBodies[0].submissionId);
  expect(finalBody.route).toBe("/practice");
  expect(finalBody.allowContact).toBe(false);
  expect(finalBody.includeDiagnostics).toBe(false);
  expect(String(finalBody.route)).not.toContain("secret");
  expect((await col.get()).size).toBe(0);
});

test("lesson understanding check-in persists all levels and clear independently across reload", async ({ page }) => {
  const root = await startDemo(page);
  await page.locator("[data-start]").click();
  await expect
    .poll(async () => (await root.collection("progress").get()).docs[0]?.data().seconds)
    .toBe(82);
  const group = page.getByRole("group", { name: "Lesson understanding check-in" });
  const levels = [
    ["Need to revisit", "revisit"],
    ["Partially understood", "partial"],
    ["Understood", "understood"],
    ["Can apply independently", "independent"],
  ] as const;
  for (const [label] of levels) {
    await expect(
      group.getByRole("button", { name: label, exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
  }
  for (const [label, expected] of levels) {
    const btn = group.getByRole("button", { name: label, exact: true });
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    for (const [otherLabel] of levels) {
      if (otherLabel === label) continue;
      await expect(
        group.getByRole("button", { name: otherLabel, exact: true }),
      ).toHaveAttribute("aria-pressed", "false");
    }
    await expect(button(page, "Mark complete")).toBeVisible();
    await expect
      .poll(async () => (await root.collection("progress").get()).docs[0]?.data().understanding)
      .toBe(expected);
    const snap = (await root.collection("progress").get()).docs[0]?.data();
    expect(snap?.seconds).toBe(82);
    expect(snap?.completed).toBe(null);
  }
  await page.reload();
  const last = group.getByRole("button", { name: "Can apply independently", exact: true });
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Mark complete")).toBeVisible();
  // Clicking the active button clears the understanding value back to null.
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(async () => (await root.collection("progress").get()).docs[0]?.data().understanding)
    .toBe(null);
  await page.reload();
  for (const [label] of levels) {
    await expect(
      group.getByRole("button", { name: label, exact: true }),
    ).toHaveAttribute("aria-pressed", "false");
  }
  const cleared = (await root.collection("progress").get()).docs[0]?.data();
  expect(cleared?.understanding).toBe(null);
  expect(cleared?.seconds).toBe(82);
  expect(cleared?.completed).toBe(null);
});

test("landing subject switcher keeps demo link synchronized across rapid switches, keyboard, reduced motion, and mobile", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/welcome");

  const cta = page.getByRole("link", { name: "Open in demo workspace" });
  const sequence = [
    ["Video editing", "/demo?subject=editing&lesson=trim", "Edit your first travel film"],
    ["Photography", "/demo?subject=photo&lesson=frame", "Take better landscape photos"],
    ["Mathematics", "/demo?subject=math&lesson=math-1", "Visual calculus & functions"],
    ["Python", "/demo?subject=python&lesson=py-1", "Python foundations"],
    ["Video editing", "/demo?subject=editing&lesson=trim", "Edit your first travel film"],
  ] as const;

  for (const [label, expectedHref] of sequence) {
    await button(page, label).click();
    await expect(cta).toHaveCount(1);
    await expect(cta).toHaveAttribute("href", expectedHref);
  }

  // Keyboard activation switches subject cleanly and navigates to matching course.
  await button(page, "Photography").focus();
  await page.keyboard.press("Enter");
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", "/demo?subject=photo&lesson=frame");
  await cta.click();
  await expect(page).toHaveURL(/\/demo\?subject=photo&lesson=frame$/);
  await expect(page.getByRole("heading", { name: "Take better landscape photos" })).toBeVisible();

  // Verify rapid switches and click navigation on mobile 390x844 viewport.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/welcome");
  await button(page, "Python").click();
  await button(page, "Video editing").click();
  await button(page, "Python").click();
  await expect(cta).toHaveCount(1);
  await expect(cta).toHaveAttribute("href", "/demo?subject=python&lesson=py-1");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(391);
  await cta.click();
  await expect(page).toHaveURL(/\/demo\?subject=python&lesson=py-1$/);
  await expect(page.getByRole("heading", { name: "Python foundations" })).toBeVisible();
});

test("planner waits for real daily target without flashing 60 min fallback", async ({ page, browser }) => {
  const { uid } = await login(page);
  await store.doc("users/" + uid).update({ daily: 300 });

  await page.addInitScript(() => {
    const flashes: string[] = [];
    (window as unknown as { __currioCapFlashes?: string[] }).__currioCapFlashes = flashes;
    const check = () => {
      const region = document.querySelector('[aria-label="Today\'s capacity"]');
      if (!region) return;
      const text = region.textContent || "";
      if (/\b(1h|60 min|over target)\b/i.test(text)) {
        flashes.push(text.trim());
      }
    };
    const obs = new MutationObserver(check);
    document.addEventListener("DOMContentLoaded", () => {
      check();
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    });
  });

  await page.goto("/planner");
  const capacity = page.getByRole("region", { name: "Today's capacity" });
  await expect(capacity.getByText("0 min of 5h scheduled", { exact: true })).toBeVisible();
  await expect(page.getByText(/Daily target · 5h/)).toBeVisible();
  await expect(page.getByText("Loading your daily target…")).toHaveCount(0);
  const flashes = await page.evaluate(
    () => (window as unknown as { __currioCapFlashes?: string[] }).__currioCapFlashes || [],
  );
  expect(flashes).toEqual([]);

  // Switching to 120 minutes updates target cleanly on reload.
  await store.doc("users/" + uid).update({ daily: 120 });
  await page.reload();
  await expect(capacity.getByText("0 min of 2h scheduled", { exact: true })).toBeVisible();
  await expect(page.getByText(/Daily target · 2h/)).toBeVisible();

  // A new user without a custom daily target still resolves to the 1h default.
  const origin = new URL(page.url()).origin;
  const freshCtx = await browser.newContext({ baseURL: origin });
  const freshErrors: string[] = [];
  try {
    const freshPage = await freshCtx.newPage();
    freshPage.on("pageerror", (e) => freshErrors.push(e.message));
    await freshPage.route("**/*", (route) =>
      new URL(route.request().url()).hostname === "127.0.0.1"
        ? route.continue()
        : route.abort(),
    );
    const fresh = await login(freshPage);
    await freshPage.goto("/planner");
    await expect(
      freshPage
        .getByRole("region", { name: "Today's capacity" })
        .getByText("0 min of 1h scheduled", { exact: true }),
    ).toBeVisible();
    await expect(freshPage.getByText(/Daily target · 1h/)).toBeVisible();
    expect(fresh.uid).not.toBe(uid);
    expect(freshErrors).toEqual([]);
  } finally {
    await freshCtx.close();
  }
});


test("new email account persists setup through reload and Settings", async ({page}) => {
  await page.emulateMedia({ reducedMotion:"reduce" });
  await page.goto("/signup");
  const email = crypto.randomUUID()+"@example.test";
  await page.locator('[name="name"]').fill("Student");
  await page.locator("input[type=email]").fill(email);
  await page.locator("input[type=password]").fill("Study-"+crypto.randomUUID());
  await page.locator("button[type=submit]").click();
  await expect(dialog(page)).toBeVisible();
  const signup = await users.getUserByEmail(email);
  await expect.poll(async ()=>(await store.doc("users/"+signup.uid).get()).get("onboarding")).toBe("pending");
  await page.evaluate(uid=>localStorage.removeItem("currio:new-user-onboarding:"+uid),signup.uid);
  await page.reload();
  await save(page,"Design");
  await save(page,"Continue");
  await dialog(page).getByRole("slider").press("ArrowRight");
  await save(page,"Sat");
  await save(page,"Save & continue");
  await save(page,"Explore dashboard");
  const user = await users.getUserByEmail(email);
  const profile = (await store.collection("users").doc(user.uid).get()).data();
  expect(profile).toMatchObject({daily:75,days:[1,2,3,4,5,6],preferred_subject:"Design",onboarding:"done"});
  await page.reload();
  await expect(page.getByRole("heading",{name:/^(Good (morning|afternoon|evening)|Late session),/})).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
  await page.goto("/settings");
  await expect(page.locator('[name="daily"]')).toHaveValue("75");
  await button(page,"Revisit study setup").click();
  await expect(dialog(page).getByRole("button",{name:"Design",exact:true})).toHaveAttribute("aria-pressed","true");
});

test("quick import, dashboard focus reload, archived fallback and empty schedule", async ({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const user = await login(page);
  await expect(dialog(page)).toHaveCount(0);
  await page.goto("/courses/import?method=playlist");
  await page.getByLabel("YouTube playlist URL",{exact:true}).fill("https://www.youtube.com/playlist?list=PL1234567890");
  await button(page,"Preview playlist").click();
  await page.getByLabel("Quick import · Course title").fill("Foundations");
  await button(page,"Create course with 2 selected").click();
  await save(page,"Open first lesson");
  const courses = store.collection("users/"+user.uid+"/courses");
  const first = (await courses.get()).docs[0];
  const lessons = await first.ref.collection("lessons").get();
  expect(lessons.size).toBe(2);
  const other = courses.doc();
  await other.set({...first.data(),title:"Second subject"});
  const module = (await first.ref.collection("modules").get()).docs[0];
  await other.collection("modules").doc("mod2").set({...module.data(),courseId:other.id});
  await other.collection("lessons").doc("lesson2").set({...lessons.docs[0].data(),courseId:other.id,moduleId:"mod2",title:"Next exercise"});
  await page.goto("/");
  const focus=page.getByLabel("Change focus course");
  await focus.selectOption(other.id);
  await expect(page.locator(".study-next-title")).toHaveText("Next exercise");
  await page.reload();
  await expect(focus).toHaveValue(other.id);
  if (process.env.CURRIO_VISUAL) await page.screenshot({path:"/tmp/c3-focus.png"});
  await other.update({archived:true});
  await page.reload();
  await expect(focus).toHaveValue("");
  await expect(page.locator(".study-next-course")).toHaveText("Foundations");
  await page.goto("/planner");
  await button(page,"Generate study plan").click();
  await dialog(page).getByLabel("Scheduling mode").selectOption("fill");
  await save(page,"Preview schedule");
  await expect(dialog(page).getByText(/0 proposed blocks/)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
});

test("failed setup retains input until a successful retry", async ({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const {uid}=await login(page);
  await page.goto("/settings");
  await button(page,"Revisit study setup").click();
  await save(page,"Science");
  await save(page,"Continue");
  const lock = store.doc("accountCleanup/"+uid);
  await lock.set({ownerId:uid});
  try {
    await save(page,"Save & continue");
    await expect(dialog(page).getByRole("alert")).toContainText("Couldn’t save");
    await expect(dialog(page).getByRole("slider")).toHaveValue("60");
  } finally {
    await lock.delete();
  }
  await save(page,"Retry");
  await save(page,"Explore dashboard");
  expect((await store.doc("users/"+uid).get()).get("preferred_subject")).toBe("Science");
});

// CI intentionally skips this Google provider popup test because tests/workspace.spec.ts blocks
// apis.google.com unless TEST_GAPI=1, and Firebase's signInWithPopup loads that client script
// even against the Auth emulator. Email account onboarding coverage above verifies the flow.
test("new Google account gets setup once via Firebase Auth emulator", async ({page})=>{
  test.skip(process.env.TEST_GAPI !== "1", "The Firebase provider popup needs the Google client script.");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/login");
  const popup = page.waitForEvent("popup",{timeout:10000});
  await button(page,"Continue with Google").click();
  const provider = await popup;
  await provider.waitForLoadState("load");
  await provider.getByText("Add new account",{exact:false}).click();
  await provider.getByText("Auto-generate user information").click();
  await provider.getByRole("button",{name:/sign in/i}).click();
  await save(page,"Skip for now");
  await expect(dialog(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading",{name:/^(Good (morning|afternoon|evening)|Late session),/})).toBeVisible();
  await expect(dialog(page)).toHaveCount(0);
});

test("note selection retains text and opens an editable linked card", async ({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await login(page);
  await page.goto("/notes");
  await button(page,"New note").click();
  await page.getByLabel("Note title").fill("Algorithm");
  const field = page.getByLabel("Note content");
  await field.fill("Binary search");
  await field.press("Control+a");
  const toolbar = page.getByRole("toolbar",{name:"Selection formatting"});
  await toolbar.getByRole("button",{name:"B",exact:true}).click();
  await expect(field).toHaveValue("**Binary search**");
  await field.press("Control+a");
  await toolbar.getByRole("button",{name:"Flashcard"}).click();
  await expect(page.locator("textarea[name=back]")).toHaveValue("**Binary search**");
  await page.locator("textarea[name=back]").fill("Halve a sorted range");
  await button(page,"Save flashcard").click();
  await expect(page.getByText("Flashcard added to revision queue")).toBeVisible();
  await expect(field).toHaveValue("**Binary search**");
});

test("successive note edits stay isolated and library previews retain the last save",async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await login(page);
  await page.goto("/notes");
  for (const name of ["Binary","Linear"]) {
    await button(page,"New note").click();
    await page.getByLabel("Note title").fill(name);
    await page.getByLabel("Note content").fill(name+" first draft");
    await save(page,"Save note");
  }
  for (const name of ["Binary","Linear"]) {
    await page.locator(".note-list-item").filter({hasText:name}).click();
    await button(page,"Edit note").click();
    const field=page.getByLabel("Note content");
    await expect(field).toHaveValue(name+" first draft");
    await field.fill("Temporary");
    await field.fill(name+" final");
    await save(page,"Save note");
    await expect(dialog(page)).toHaveCount(0);
  }
  await page.goto("/library");
  await button(page,"List view").click();
  for (const name of ["Binary","Linear"]) {
    const preview=page.locator(".library-preview").filter({hasText:name});
    await preview.locator("summary").click();
    await expect(preview.locator("p")).toHaveText(name+" final");
  }
});

test("a timer shared by two tabs is cleared in both after one save",async({page,context})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const user=await startDemo(page);
  await button(page,"Start study timer").click();
  const peer=await context.newPage();
  await peer.route("**/*",route=>new URL(route.request().url()).hostname==="127.0.0.1" ? route.continue() : route.abort());
  await peer.emulateMedia({reducedMotion:"reduce"});
  await peer.goto(page.url());
  await expect(button(peer,"Pause timer")).toBeVisible();
  await expect(button(peer,"Stop & save")).toBeEnabled();
  await button(peer,"Pause timer").click();
  await expect(button(page,"Resume timer")).toBeVisible();
  await button(page,"Stop & save").click();
  await expect(button(peer,"Start study timer")).toBeVisible();
  await expect.poll(async()=>(await user.collection("sessions").get()).size).toBe(1);
});

test("revision displays a card missing its legacy ease value without changing the document", async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  const user=await login(page);
  const root=store.doc("users/"+user.uid);
  const timestamps={ownerId:user.uid,createdAt:new Date(),updatedAt:new Date()};
  await root.collection("decks").doc("first").set({...timestamps,title:"Study"});
  const card=root.collection("cards").doc("older");
  await card.set({...timestamps,deckId:"first",kind:"qa",front:"Define recursion",back:"A function calling itself",interval:0,repetitions:0,lapses:0,due_date:"2000-01-01",suspended:false});
  await page.goto("/revision");
  await expect(page.getByText("Define recursion").first()).toBeVisible();
  if (process.env.CURRIO_VISUAL) await page.screenshot({path:"/tmp/c3-card-fixed.png"});
  await button(page,"Show answer").click();
  await expect(page.getByText("A function calling itself").first()).toBeVisible();
  expect((await card.get()).get("ease_factor")).toBeUndefined();
});

for (const independent of [false, true]) {
  test("overdue deep link and competing " + (independent ? "devices" : "tabs"), async ({page, browser}) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const {uid, email, password} = await login(page);
    const root = store.doc("users/" + uid);
    await root.update({ daily: 30, days: [0,1,2,3,4,5,6], timezone: "Asia/Kolkata" });
    const tasks = root.collection("tasks");
    await Promise.all(["Alpha", "Beta", "Fixed"].map(title => tasks.doc(title).set({
      title, ownerId: uid, date: "2020-01-01", minutes: 30, kind: "Study", done: false,
      createdAt: new Date(), updatedAt: new Date(),
      ...(title === "Fixed" ? { startMinute: 540, timeZone: "Asia/Kolkata" } : {}),
    })));
    const peer = independent ? await browser.newPage({ serviceWorkers: "block" }) : await page.context().newPage();
    try {
      await peer.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
      await peer.emulateMedia({ reducedMotion: "reduce" });
      const origin = new URL(page.url()).origin;
      if (independent) {
        await peer.goto(origin + "/login");
        await peer.locator("input[type=email]").fill(email);
        await peer.locator("input[type=password]").fill(password);
        await peer.locator("button[type=submit]").click();
        await expect(peer.locator(".db-overdue-note")).toBeVisible();
      }
      await page.reload();
      await page.locator(".db-overdue-note").click();
      await expect(page).toHaveURL(/planner\?filter=overdue/);
      await expect(page.getByText("Manual rescheduling required")).toBeVisible();
      await expect(page.locator(".task-list").getByText("Fixed", {exact:true})).toBeVisible();
      await peer.goto(origin + "/planner?filter=overdue");
      const both = [page, peer];
      await Promise.all(both.map(async (p, i) => {
        await button(p, "Recover 2 untimed").click();
        await dialog(p).getByRole("checkbox", { name: i ? /Alpha/ : /Beta/ }).uncheck();
        await dialog(p).locator('input[type=date]').fill("2099-01-01");
        await expect(dialog(p).getByText(/→ 2099-01-01/)).toBeVisible();
      }));
      await Promise.all(both.map(p => save(p, "Apply to 1 task")));
      await expect.poll(async () => (await tasks.where("date","==","2099-01-01").get()).size).toBe(1);
      await expect.poll(async () => (await Promise.all(both.map(p => dialog(p).getByText(/1 unscheduled/).count()))).reduce((a,b)=>a+b)).toBe(1);
      expect((await tasks.where("date","==","2020-01-01").get()).size).toBe(2);
      expect((await tasks.doc("Fixed").get()).get("date")).toBe("2020-01-01");
      for (const p of both) {
        if (await dialog(p).count()) await button(p, "Cancel").click();
        await expect(button(p, "Recover 1 untimed")).toBeVisible();
      }
    } finally {
      await peer.close();
    }
  });
}

test.describe("installed workspace", () => {
  test.use({ serviceWorkers: "allow" });
  test("offline note reconnects and logout isolates the next learner", async ({page, context}) => {
    await page.emulateMedia({reducedMotion:"reduce"});
    const { uid } = await login(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
    await page.goto("/notes");
    await button(page, "New note").click();
    await page.getByLabel("Note title").fill("Private revision");
    await page.getByLabel("Note content").fill("Original");
    await save(page, "Save note");
    await button(page, "Actions for note Private revision").click();
    await page.getByText("Save for offline use", {exact:true}).click();
    const notes = store.collection("users/" + uid + "/notes");
    await context.setOffline(true);
    await expect(page.getByText("Offline notes", {exact:true})).toBeVisible();
    await page.reload();
    await page.getByLabel("Private revision").fill("Edited offline");
    await context.setOffline(false);
    await expect.poll(async () => (await notes.get()).docs[0].get("body")).toBe("Edited offline");
    const cached = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      await reg.update();
      const requests = await Promise.all((await caches.keys()).map(async k => (await caches.open(k)).keys()));
      return requests.flat().map(r => new URL(r.url).pathname);
    });
    expect(cached).toContain("/index.html");
    expect(cached.some(path => path.startsWith("/api/"))).toBe(false);
    await button(page, "Profile menu").click();
    await button(page, "Sign out").click();
    await expect(page.getByRole("link", {name:"Sign in",exact:true})).toBeVisible();
    await login(page);
    await page.goto("/notes");
    await expect(page.getByRole("button", {name:"New note"}).first()).toBeVisible();
    await expect(page.getByText("Private revision")).toHaveCount(0);
    expect(await page.evaluate(id => Object.keys(localStorage).some(k => k.includes(id)), uid)).toBe(false);
  });
});

test("landing theme, menu contrast and short-screen playlist navigation", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "dark" });
  await page.setViewportSize({ width: 667, height: 320 });
  await page.goto("/welcome");
  const root = page.locator(".lp-root");
  const background = () => root.evaluate(el => getComputedStyle(el).backgroundColor);
  const dark = await background();
  const resource = page.locator(".lp-tab-chip").last();
  await resource.scrollIntoViewIfNeeded();
  await resource.click();
  await expect(resource).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => window.scrollTo(0,0));
  const menu = page.locator(".lp-mobile-toggle");
  const playlist = page.locator(".lp-mobile-menu .lp-btn-primary");
  for (const theme of ["dark", "light"]) {
    if (theme === "light") {
      await button(page, "Toggle theme").click();
      await expect.poll(background).not.toBe(dark);
      const light = await background();
      await page.reload();
      await expect.poll(background).toBe(light);
    }
    await menu.click();
    await expect(playlist).toBeInViewport({ ratio: 1 });
    const contrast = await playlist.evaluate(el => {
      const style = getComputedStyle(el);
      const luminance = (rgb: string) => {
        const [r,g,b] = rgb.match(/\d+/g)!.map(channel => {
          const c = Number(channel) / 255;
          return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
        });
        return .2126*r + .7152*g + .0722*b;
      };
      const fg = luminance(style.color), bg = luminance(style.backgroundColor);
      return (Math.max(fg,bg)+.05) / (Math.min(fg,bg)+.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    await page.keyboard.press("Escape");
    await expect(menu).toBeFocused();
    await expect(playlist).toHaveCount(0);
  }
  await menu.click();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(playlist).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 568 });
  await menu.click();
  await playlist.click();
  await expect(page).toHaveURL(/login\?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist/);
  await expect(page.locator("html")).toHaveClass(/light/);
  await button(page, "Toggle theme").click();
  await expect(page.locator("html")).not.toHaveClass(/light/);
});

test("phone drawer shortcut, library tabs, custom duration and demo focus", async ({page}) => {
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:320,height:568});
  await login(page);
  await button(page,"Toggle sidebar").click();
  const shortcut = page.locator(".sidebar-import");
  await expect(shortcut).toBeInViewport({ratio:1});
  await shortcut.click();
  await expect(page.getByLabel("YouTube playlist URL",{exact:true})).toBeVisible();
  await page.setViewportSize({width:568,height:320});
  await expect(button(page,"Preview playlist")).toBeVisible();
  await button(page,"Preview playlist").scrollIntoViewIfNeeded();
  await expect(button(page,"Preview playlist")).toBeInViewport({ratio:1});
  await page.setViewportSize({width:320,height:568});
  await page.goto("/library");
  const tabs = page.getByRole("tablist",{name:"Library sections"}).getByRole("tab");
  await expect(tabs).toHaveCount(5);
  for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ratio:1});
  await tabs.last().click();
  await expect(tabs.last()).toHaveAttribute("aria-selected","true");
  await page.goto("/quick-study");
  const minutes = page.getByLabel("Custom session minutes");
  await minutes.clear();
  await minutes.pressSequentially("15");
  await minutes.blur();
  await expect(minutes).toHaveValue("15");
  await page.goto("/demo");
  await page.setViewportSize({width:568,height:320});
  const lessons = page.getByRole("button",{name:/^Lessons \(/});
  await expect(page.locator(".dm-outline")).toBeHidden();
  await lessons.click();
  await expect(page.locator(".dm-drawer-close")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(lessons).toBeFocused();
});

test("landing follows system changes and explicit theme choices from another tab", async ({page, context}) => {
  await page.emulateMedia({reducedMotion:"reduce",colorScheme:"dark"});
  await page.goto("/welcome");
  await page.evaluate(() => localStorage.setItem("theme","system"));
  await page.reload();
  const html = page.locator("html");
  await expect(html).not.toHaveClass(/light/);
  await page.emulateMedia({colorScheme:"light"});
  await expect(html).toHaveClass(/light/);
  const other = await context.newPage();
  await other.route("**/*", route =>
    new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  await other.goto("/login");
  await other.evaluate(() => localStorage.setItem("theme","dark"));
  await expect(html).not.toHaveClass(/light/);
  await other.close();
});
