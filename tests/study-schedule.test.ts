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
