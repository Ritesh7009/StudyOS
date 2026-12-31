import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { clampProgressPercent, formatProgressPercent } from "../src/lib/format.ts";
import {
  calendarDates,
  formatCalendarDate,
  isValidTimeZone,
  shiftCalendarDate,
  studyToday,
} from "../src/lib/date.ts";
import { buildQuickStudyPlan } from "../src/lib/quickStudy.ts";
import { courses, readSubject } from "../src/features/marketing/sample.ts";

test("progress formatting handles zero, <1%, complete, and overflow bounds", () => {
  assert.equal(formatProgressPercent(0, 0), "0%");
  assert.equal(clampProgressPercent(0, 0), 0);
  assert.equal(formatProgressPercent(0, 10), "0%");
  assert.equal(formatProgressPercent(1, 348), "<1%");
  assert.equal(clampProgressPercent(1, 348) > 0, true);
  assert.equal(formatProgressPercent(2, 348), "<1%");
  assert.equal(formatProgressPercent(4, 348), "1%");
  assert.equal(formatProgressPercent(348, 348), "100%");
  assert.equal(formatProgressPercent(400, 348), "100%");
  assert.equal(clampProgressPercent(400, 348), 100);
});

test("calendar date utilities respect valid timezones and rollovers", () => {
  assert.equal(isValidTimeZone("Asia/Kolkata"), true);
  assert.equal(isValidTimeZone("UTC"), true);
  assert.equal(isValidTimeZone("Not/A_Zone"), false);
  assert.equal(isValidTimeZone(""), false);

  // 2026-12-31T20:30:00Z is still Dec 31 in UTC, already Jan 1 2027 in Asia/Kolkata (+05:30).
  const boundary = new Date("2026-12-31T20:30:00.000Z");
  assert.equal(formatCalendarDate(boundary, "UTC"), "2026-12-31");
  assert.equal(formatCalendarDate(boundary, "Asia/Kolkata"), "2027-01-01");
  assert.equal(studyToday("UTC", boundary), "2026-12-31");
  assert.equal(studyToday("Asia/Kolkata", boundary), "2027-01-01");

  // Month & year rollover
  assert.equal(shiftCalendarDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftCalendarDate("2026-02-28", 1), "2026-03-01");
  assert.equal(shiftCalendarDate("2027-01-01", -1), "2026-12-31");

  // Accepts both ISO string and Date object
  assert.deepEqual(calendarDates(3, "2026-12-30"), [
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
  ]);
  assert.deepEqual(calendarDates(2, boundary, "UTC"), [
    "2026-12-31",
    "2027-01-01",
  ]);
});

test("Quick Study routes directly to due cards, practice items, and mistake entries", () => {
  const plan = buildQuickStudyPlan({
    targetMinutes: 45,
    today: "2026-12-30",
    dueCards: 5,
    pendingPractice: [{ id: "prac 1/a", title: "Binary search drill" }],
    unresolvedMistakes: [{ id: "mist-42", title: "Loop bound off-by-one" }],
  });
  const revision = plan.find((s) => s.kind === "revision");
  const practice = plan.find((s) => s.kind === "practice");
  const mistake = plan.find((s) => s.kind === "mistakes");
  assert.equal(revision?.href, "/revision?mode=due");
  assert.equal(practice?.href, "/practice?item=prac%201%2Fa");
  assert.equal(mistake?.href, "/mistakes?item=mist-42");
});

test("landing sample data includes math subject and validates readSubject safely", () => {
  assert.equal(readSubject("python"), "python");
  assert.equal(readSubject("editing"), "editing");
  assert.equal(readSubject("photo"), "photo");
  assert.equal(readSubject("math"), "math");
  assert.equal(readSubject("unknown"), "editing");
  assert.ok(courses.math[0]?.lessons.length >= 3);
  assert.equal(courses.math[0].lessons[0].id, "math-1");
});

test("accessibility labels, shared PracticeSectionNav, and landing preview are wired", () => {
  const revisionSrc = fs.readFileSync("src/features/revision/Revision.tsx", "utf8");
  for (const [label, key] of [
    ["Again (1)", "1"],
    ["Hard (2)", "2"],
    ["Good (3)", "3"],
    ["Easy (4)", "4"],
  ]) {
    assert.ok(revisionSrc.includes(`aria-label="${label}"`), `Missing aria-label="${label}"`);
    assert.ok(revisionSrc.includes(`aria-keyshortcuts="${key}"`), `Missing aria-keyshortcuts="${key}"`);
  }
  for (const file of [
    "src/features/revision/Revision.tsx",
    "src/features/planner/Practice.tsx",
    "src/features/practice/MistakeNotebook.tsx",
  ]) {
    const src = fs.readFileSync(file, "utf8");
    assert.ok(src.includes("<PracticeSectionNav />"), `${file} should mount PracticeSectionNav`);
  }
  const landingSrc = fs.readFileSync("src/features/marketing/Landing.tsx", "utf8");
  assert.ok(landingSrc.includes("lp-subject-bar"), "Landing should render subject switcher");
  assert.ok(landingSrc.includes('id="faq"'), "Landing should render FAQ section");
  assert.ok(landingSrc.includes("<Theme />"), "Landing footer should render Theme toggle");
  assert.ok(landingSrc.includes('Plan & remember'), "Landing should keep Plan & remember tab");
});

test("practice orders open weeks numerically before completed work", async () => {
  const { practiceOrder } = await import("../src/lib/workload.ts");
  const tasks = ["W1 done", "W10", "Week 2", "W1 · Basics", "W1 · Variables"].map(
    (title, i) => ({title, done: i === 0}),
  );
  assert.deepEqual(tasks.sort(practiceOrder).map(t => t.title),
    ["W1 · Basics", "W1 · Variables", "Week 2", "W10", "W1 done"]);
});

test("Quick Study ranks weeks before creation order without displacing due work", () => {
  const items = [
    { id: "later", title: "W10 Graphs", created_at: "2026-01-01" },
    { id: "next", title: "Arrays", week: 2, created_at: "2026-02-01" },
  ];
  const selected = (due: boolean) => buildQuickStudyPlan({
    today: "2026-12-30", targetMinutes: 30,
    pendingPractice: due ? [...items, { id: "due", title: "W12", scheduled_date: "2026-12-30" }] : items,
  }).find(s => s.kind === "practice")?.id;
  assert.equal(selected(false), "practice-next");
  assert.equal(selected(true), "practice-due");
});
