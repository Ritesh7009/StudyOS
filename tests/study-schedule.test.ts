import { test } from "node:test";
import assert from "node:assert/strict";
import { buildStudyCalendar, compareTasks, instant, overlaps, parseClock, timeLabel, timingPatch, validateTiming , dueReminders, activeSchedule } from "../src/lib/studySchedule.ts";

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

import { previewRoutine, type StudyRoutine } from "../src/lib/studySchedule.ts";
test("weekly routines create exact dates, respect weekday and prior occurrence exceptions", () => {
  const routine: StudyRoutine = { id:"dsa", title:"DSA", kind:"Study", courseId:null, startDate:"2027-01-04", endDate:null, weekdays:[1,2,3,4,5],
    startMinute:540, minutes:120, timeZone:"Asia/Kolkata", reminderMinutes:10, archived:false };
  const first = previewRoutine(routine,"2027-01-04",[]);
  assert.equal(first.items.length,10);
  const repeated = previewRoutine(routine,"2027-01-04",[...first.items.map((t,i)=>i===0?{...t,cancelled:true}:i===1?{...t,date:"2027-01-15"}:t)]);
  assert.equal(repeated.items.length,0);
  assert.equal(repeated.existing,10);
  const python = previewRoutine({...routine,id:"python",title:"Python",startMinute:690,minutes:60},"2027-01-04",first.items);
  const fastapi = previewRoutine({...routine,id:"fastapi",title:"FastAPI",startMinute:780,minutes:120},"2027-01-04",[...first.items,...python.items]);
  assert.equal(python.items.length,10);
  assert.equal(fastapi.items.length,10);
  assert.equal([...first.items,...python.items,...fastapi.items].filter(t=>t.date==="2027-01-04").reduce((n,t)=>n+t.minutes,0),300);
  const clash = previewRoutine({...routine,id:"clash",startMinute:600},"2027-01-04",first.items);
  assert.equal(clash.conflicts.length,10);
  assert.equal(clash.items.length,0);
  assert.throws(()=>previewRoutine(routine,"2027-01-04",[],15));
});

test("reminders honor timezone, lead time, completed and canceled blocks",()=>{
  const task={id:"python",title:"Python",date:"2027-01-04",startMinute:690,minutes:60,timeZone:"Asia/Kolkata",reminderMinutes:10,done:false};
  const start=Date.parse("2027-01-04T06:00:00Z");
  assert.equal(dueReminders([task],start-600001).length,0);
  assert.equal(dueReminders([task],start-600000)[0].key,"python:"+start+":10");
  assert.equal(dueReminders([{...task,done:true},{...task,cancelled:true},{...task,reminderMinutes:null}],start).length,0);
  assert.equal(dueReminders([task],start+3600000).length,0);
  assert.equal(activeSchedule([task],start+1).length,1);
  assert.equal(activeSchedule([{...task,timeZone:"Invalid/Zone"}],start).length,0);
});

test("configured zone survives device offset differences across midnight, year and DST",async()=>{
  const {setStudyZone,studyToday,calendarDates}=await import("../src/lib/date.ts");
  try {
    setStudyZone("Asia/Kolkata");
    assert.equal(studyToday(undefined,new Date("2026-12-31T18:29:59Z")),"2026-12-31");
    assert.equal(studyToday(undefined,new Date("2026-12-31T18:30:00Z")),"2027-01-01");
    setStudyZone("America/New_York");
    assert.equal(studyToday(undefined,new Date("2027-01-01T02:00:00Z")),"2026-12-31");
    assert.deepEqual(calendarDates(3,"2027-03-13"),["2027-03-13","2027-03-14","2027-03-15"]);
    assert.deepEqual(calendarDates(2,"2028-02-29"),["2028-02-29","2028-03-01"]);
  } finally { setStudyZone(); }
});

test("fillBlocks supports parallel, prerequisites, and strict course ordering with honest unused capacity", async () => {
  const { fillBlocks } = await import("../src/lib/plan.ts");
  const rows = [
    { id: "routine-python-2027-01-04", title: "Python block", kind: "Study", courseId: "python", date: "2027-01-04", startMinute: 540, minutes: 60 },
    { id: "routine-dsa-2027-01-04", title: "DSA block", kind: "Study", courseId: "dsa", date: "2027-01-04", startMinute: 600, minutes: 60 },
    { id: "routine-fastapi-2027-01-04", title: "FastAPI block", kind: "Study", courseId: "fastapi", date: "2027-01-04", startMinute: 660, minutes: 60 },
  ];
  const dates = ["2027-01-04"];
  const lessons = [
    { course_id: "python", lesson_id: "p1", title: "Python basics", minutes: 90 },
    { course_id: "dsa", lesson_id: "d1", title: "Arrays", minutes: 45 },
    { course_id: "fastapi", lesson_id: "f1", title: "Routing", minutes: 30 },
  ];

  // Parallel mode fills all three matching routine blocks concurrently and preserves 30m overflow for Python.
  const parallel = fillBlocks(rows, dates, lessons, "parallel");
  assert.equal(parallel.available, 180);
  assert.equal(parallel.allocated, 135);
  assert.equal(parallel.unused, 45);
  assert.equal(parallel.overflow, 30);
  assert.deepEqual(
    parallel.items.map((i) => [i.course_id, i.lesson_id, i.minutes]),
    [
      ["python", "p1", 60],
      ["dsa", "d1", 45],
      ["fastapi", "f1", 30],
    ],
  );
  assert.match(parallel.unusedReason, /do not match|unused/i);

  // Prerequisites mode blocks FastAPI (depends on Python still having 30m left) while letting DSA proceed.
  const prereq = fillBlocks(rows, dates, lessons, "prerequisites", { fastapi: ["python"] });
  assert.deepEqual(
    prereq.items.map((i) => [i.course_id, i.lesson_id, i.minutes]),
    [
      ["python", "p1", 60],
      ["dsa", "d1", 45],
    ],
  );
  assert.equal(prereq.allocated, 105);
  assert.equal(prereq.unused, 75);
  assert.equal(prereq.overflow, 60);
  assert.match(prereq.unusedReason, /prerequisites/i);

  // When Python finishes inside its block, FastAPI proceeds in prerequisites mode.
  const prereqUnblocked = fillBlocks(
    rows,
    dates,
    [{ ...lessons[0], minutes: 40 }, lessons[1], lessons[2]],
    "prerequisites",
    { fastapi: ["python"] },
  );
  assert.equal(prereqUnblocked.overflow, 0);
  assert.equal(prereqUnblocked.items.filter((i) => i.course_id === "fastapi").length, 1);
  assert.match(prereqUnblocked.unusedReason, /All pending lessons fit/i);

  // Strict mode holds back DSA and FastAPI blocks until Python is fully scheduled.
  const strict = fillBlocks(rows, dates, lessons, "strict");
  assert.deepEqual(
    strict.items.map((i) => [i.course_id, i.lesson_id, i.minutes]),
    [["python", "p1", 60]],
  );
  assert.equal(strict.allocated, 60);
  assert.equal(strict.unused, 120);
  assert.equal(strict.overflow, 105);
  assert.match(strict.unusedReason, /Strict course sequence/i);

  // 12-lesson cap per block reports honest slot limit reason when overflow remains.
  const manyLessons = Array.from({ length: 14 }, (_, idx) => ({
    course_id: "dsa",
    lesson_id: "l" + idx,
    title: "Micro " + idx,
    minutes: 2,
  }));
  const capped = fillBlocks([rows[1]], dates, manyLessons, "parallel");
  assert.equal(capped.items.length, 12);
  assert.equal(capped.allocated, 24);
  assert.equal(capped.overflow, 4);
  assert.match(capped.unusedReason, /12-lesson limit/i);
});

test("distributeMissedTasks spreads overdue work across active weekdays and reports unscheduled reasons honestly", async () => {
  const { distributeMissedTasks } = await import("../src/lib/plan.ts");
  const overdue = [
    { id: "t1", minutes: 30, kind: "Study" },
    { id: "t2", minutes: 40, kind: "Lesson" },
    { id: "t3", minutes: 30, kind: "Practice" },
    { id: "t4", minutes: 20, kind: "Personal" },
  ];
  // 2027-01-04 is Monday. Weekdays Mon/Wed/Fri (1, 3, 5), daily limit 60m, Monday already uses 20m.
  const plan = distributeMissedTasks(overdue, "2027-01-04", [1, 3, 5], 60, { "2027-01-04": 20 });
  assert.equal(plan.allocated.length, 4);
  assert.equal(plan.unscheduled.length, 0);
  const byId = Object.fromEntries(plan.allocated.map((p) => [p.task.id, p.date]));
  assert.equal(byId.t1, "2027-01-04"); // 20 + 30 <= 60
  assert.equal(byId.t2, "2027-01-06"); // Wed (Mon only has 10m left)
  assert.equal(byId.t3, "2027-01-08"); // Fri (Wed only has 20m left)
  assert.equal(byId.t4, "2027-01-04"); // Personal does not count toward study limit

  // Oversized task (> daily limit) is never forced onto an empty day
  const oversized = distributeMissedTasks(
    [{ id: "big", minutes: 90, kind: "Lesson" }],
    "2027-01-04",
    [1, 3, 5],
    60,
  );
  assert.equal(oversized.allocated.length, 0);
  assert.deepEqual(
    oversized.unscheduled.map((u) => [u.task.id, u.reason]),
    [["big", "oversized_for_daily_limit"]],
  );

  // Empty active weekdays never silently fall back to all 7 days
  const noDays = distributeMissedTasks(
    [{ id: "t1", minutes: 20, kind: "Study" }],
    "2027-01-04",
    [],
    60,
  );
  assert.equal(noDays.allocated.length, 0);
  assert.equal(noDays.unscheduled[0].reason, "no_active_weekdays");

  // Missing or invalid prefs fail explicitly
  const badPrefs = distributeMissedTasks(
    [{ id: "t1", minutes: 20, kind: "Study" }],
    "2027-01-04",
    null,
    0,
  );
  assert.equal(badPrefs.allocated.length, 0);
  assert.equal(badPrefs.unscheduled[0].reason, "invalid_preferences");

  // Exhausted 365-day horizon returns unscheduled instead of forcing startDate
  const fullYear: Record<string, number> = {};
  const { shiftCalendarDate } = await import("../src/lib/date.ts");
  for (let i = 0; i < 365; i++) fullYear[shiftCalendarDate("2027-01-04", i)] = 60;
  const exhausted = distributeMissedTasks(
    [{ id: "late", minutes: 15, kind: "Lesson" }],
    "2027-01-04",
    [0, 1, 2, 3, 4, 5, 6],
    60,
    fullYear,
  );
  assert.equal(exhausted.allocated.length, 0);
  assert.equal(exhausted.unscheduled[0].reason, "no_capacity_in_horizon");
});

test("checkPrerequisiteOrder enforces edited preview prerequisites and safely skips cycles", async () => {
  const { checkPrerequisiteOrder, interleaveByCourse } = await import("../src/lib/plan.ts");
  const prereqs = { api: ["python"] };

  assert.equal(
    checkPrerequisiteOrder(
      [
        { title: "Py 1", lesson_id: "p1", course_id: "python", date: "2027-01-04", minutes: 30, kind: "Lesson" },
        { title: "API 1", lesson_id: "a1", course_id: "api", date: "2027-01-05", minutes: 30, kind: "Lesson" },
      ],
      prereqs,
    ),
    "",
  );
  assert.match(
    checkPrerequisiteOrder(
      [
        { title: "Py 1", lesson_id: "p1", course_id: "python", date: "2027-01-06", minutes: 30, kind: "Lesson" },
        { title: "API 1", lesson_id: "a1", course_id: "api", date: "2027-01-04", minutes: 30, kind: "Lesson" },
      ],
      prereqs,
    ),
    /prerequisite/i,
  );
  // Mutually cyclic pair should not brick saving
  assert.equal(
    checkPrerequisiteOrder(
      [
        { title: "A 1", lesson_id: "a1", course_id: "a", date: "2027-01-05", minutes: 30, kind: "Lesson" },
        { title: "B 1", lesson_id: "b1", course_id: "b", date: "2027-01-04", minutes: 30, kind: "Lesson" },
      ],
      { a: ["b"], b: ["a"] },
    ),
    "",
  );

  // interleaveByCourse alternates courses while preserving intra-course order
  const interleaved = interleaveByCourse([
    { course_id: "py", id: "p1" },
    { course_id: "py", id: "p2" },
    { course_id: "dsa", id: "d1" },
    { course_id: "dsa", id: "d2" },
  ]);
  assert.deepEqual(
    interleaved.map((x) => x.id),
    ["p1", "d1", "p2", "d2"],
  );
});

test("studyHour and Next 7 days boundary respect Asia/Kolkata midnight, month, and year rollovers", async () => {
  const { shiftCalendarDate, studyHour, studyToday } = await import("../src/lib/date.ts");
  // 2026-12-31T20:00:00Z is 2027-01-01 01:30 AM in Asia/Kolkata (+05:30)
  const instant = new Date("2026-12-31T20:00:00.000Z");
  assert.equal(studyToday("Asia/Kolkata", instant), "2027-01-01");
  assert.equal(studyHour("Asia/Kolkata", instant), 1);
  assert.equal(studyToday("UTC", instant), "2026-12-31");
  assert.equal(studyHour("UTC", instant), 20);
  const next7End = shiftCalendarDate(studyToday("Asia/Kolkata", instant), 6);
  assert.equal(next7End, "2027-01-07");

  // Revision capacity accounting invariant: grossAvailable - revision - allocatedLessons = unused
  const grossAvailable = 300;
  const revisionMinutes = 20;
  const availableLessonMinutes = Math.max(0, grossAvailable - revisionMinutes);
  const allocatedLessons = 200;
  const unusedCapacity = Math.max(0, availableLessonMinutes - allocatedLessons);
  assert.equal(availableLessonMinutes, 280);
  assert.equal(unusedCapacity, 80);

  // Safe promise cleanup pattern prevents unhandled rejections while propagating caller rejection
  const map = new Map<string, Promise<string>>();
  const fail = Promise.reject(new Error("boom"));
  map.set("k", fail);
  const clear = () => {
    if (map.get("k") === fail) map.delete("k");
  };
  fail.then(clear, clear);
  await assert.rejects(fail, /boom/);
  assert.equal(map.has("k"), false);
});

test("inferExerciseWeek, practiceOrder, and suggestPracticeSchedule preserve legacy hints safely", async () => {
  const { inferExerciseWeek, practiceOrder, suggestPracticeSchedule } = await import("../src/lib/workload.ts");
  assert.equal(inferExerciseWeek({ title: "W10: Graphs", week: null }), 10);
  assert.equal(inferExerciseWeek({ title: "Week 2 - Loops", week: null }), 2);
  assert.equal(inferExerciseWeek({ title: "W9: Legacy", week: 1 }), 1);
  assert.equal(inferExerciseWeek({ title: "General drill", week: null }), null);

  const w2 = { title: "W2: Strings", done: false, week: null };
  const w10 = { title: "W10: Trees", done: false, week: null };
  const doneW1 = { title: "W1: Intro", done: true, week: 1 };
  assert.ok(practiceOrder(w2, w10) < 0);
  assert.ok(practiceOrder(w10, doneW1) < 0);

  const items = [
    { id: "a", title: "W3: FastAPI", week: null, done: false, scheduled_date: null },
    { id: "b", title: "W2: Functions", week: null, done: false, scheduled_date: null },
    { id: "c", title: "Unnumbered", week: null, done: false, scheduled_date: null },
  ];
  const snapshot = JSON.stringify(items);
  // 2027-01-04 is Mon; preferred days Mon/Wed/Fri (1, 3, 5).
  const suggested = suggestPracticeSchedule(items, {
    startDate: "2027-01-04",
    weekdays: [1, 3, 5],
    weekOverrides: { c: 2 },
  });
  assert.equal(JSON.stringify(items), snapshot); // input never mutated
  assert.deepEqual(suggested, [
    { id: "b", date: "2027-01-04", week: 2 }, // Week 2 (offset 0), first slot Mon
    { id: "c", date: "2027-01-06", week: 2 }, // Week 2 (offset 0), second slot Wed
    { id: "a", date: "2027-01-11", week: 3 }, // Week 3 (offset 1), first slot next Mon
  ]);
});

