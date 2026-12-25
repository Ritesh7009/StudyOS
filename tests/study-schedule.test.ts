import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStudyCalendar, compareTasks, instant, overlaps, parseClock, timeLabel, timingPatch, validateTiming } from "../src/lib/studySchedule.ts";

test("three timed blocks in Asia/Kolkata preserve 300 minutes and exact UTC times", () => {
  const tasks = [["DSA", "09:00", 120], ["Python", "11:30", 60], ["FastAPI", "13:00", 120]].map(([title, time, minutes], i) => ({
    ...validateTiming({ date: "2027-01-04", startMinute: parseClock(String(time)), minutes: Number(minutes), timeZone: "Asia/Kolkata", reminderMinutes: 10 }),
    id: String(i), title: String(title), kind: "Study"
  }));
  assert.equal(tasks.reduce((sum, t) => sum + t.minutes, 0), 300);
  assert.equal(timeLabel(tasks[1]), "11:30–12:30 · Asia/Kolkata");
  assert.deepEqual([...tasks].reverse().sort(compareTasks), tasks);
  assert.equal(overlaps(tasks[0], tasks[1]), false);
  assert.equal(overlaps(tasks[0], { ...tasks[0], startMinute: 600 }), true);
  const ics = buildStudyCalendar(tasks, Date.UTC(2027, 0, 1));
  for (const stamp of ["20270104T033000Z", "20270104T060000Z", "20270104T073000Z"])
    assert.ok(ics.includes("DTSTART:" + stamp));
  assert.ok(ics.includes("TRIGGER:-PT10M"));
});

test("validates dates, durations, zones, DST gaps, and ambiguous time consistently", () => {
  const base = { date: "2027-01-04", minutes: 60, startMinute: 540, timeZone: "Asia/Kolkata" };
  for (const p of [{ date: "2027-02-30" }, { minutes: NaN }, { startMinute: 1439 }, { timeZone: "not-a-zone" }])
    assert.throws(() => validateTiming({ ...base, ...p }));
  assert.throws(() => instant("2027-03-14", 150, "America/New_York"));
  assert.equal(instant("2027-11-07", 90, "America/New_York"), Date.UTC(2027, 10, 7, 5, 30));
  assert.equal(timingPatch(base, { date: null }).startMinute, null);
  assert.equal(timingPatch(base, { date: null }).timeZone, null);
});

test("calendar preserves legacy all-day tasks, escapes text and ends with CRLF", () => {
  const ics = buildStudyCalendar([{ id: "old", title: "Read, notes\nNext", kind: "Study", date: "2027-01-04", minutes: 25 }], 0);
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20270104"));
  assert.ok(ics.includes("DTEND;VALUE=DATE:20270105"));
  assert.ok(ics.includes("SUMMARY:Read\\, notes\\nNext"));
  assert.ok(ics.endsWith("\r\n"));
});
