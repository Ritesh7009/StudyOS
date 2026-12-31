import { test, after } from "node:test";
import assert from "node:assert/strict";
import { account, store, users, projectId } from "./local.ts";
import { db } from "../src/lib/database.ts";
import { auth } from "../src/lib/firebase.ts";
import { terminate } from "firebase/firestore";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import {
  ensureUserProfile,
  firestoreRequest,
  importStructuredCourse,
  readMetrics,
  clearStudyCache,
} from "../src/services/firestoreApi.ts";
import { latest } from "../src/types/index.ts";
assert.equal(auth.app.options.projectId, projectId);
const api = firestoreRequest<any>;
const create = (path: string, data: object) => api(path, "POST", data);
const patch = (path: string, data: object) => api(path, "PATCH", data);
const del = (path: string) => api(path, "DELETE");
async function login(verified = true) {
  const u = await account(verified);
  await signInWithEmailAndPassword(auth, u.email, u.password);
  await ensureUserProfile(u.uid, "Test", u.email);
  return store.collection("users").doc(u.uid);
}
after(async () => {
  await signOut(auth);
  await terminate(db);
  await store.terminate();
});

test("course, module and lesson CRUD, completion, resume, notes, bookmarks and planner", async () => {
  await login();
  const c = await create("courses", { title: "Python" });
  const course = "courses/" + c.id;
  await patch(course, { title: "New title" });
  const m = await create(course + "/modules", { title: "Foundations" });
  const mod = "modules/" + m.id;
  await patch(mod, { title: "Updated module" });
  const l = await create(mod + "/lessons", {
    title: "Video",
    kind: "YouTube",
    url: "https://youtu.be/abcdefghijk",
  });
  const lesson = "lessons/" + l.id;
  await patch(lesson, { title: "Updated lesson" });
  const other = await create(mod + "/lessons", { title: "Other" });
  await api(lesson + "/progress", "PUT", { seconds: 82, course_id: c.id });
  await api(lesson + "/progress", "PUT", { active: true, course_id: c.id });
  await create(lesson + "/complete", {});
  await create(course + "/lessons/bulk", {
    action: "complete",
    ids: [other.id],
  });
  await create(course + "/lessons/bulk", { action: "reset", ids: [other.id] });
  await create("courses", { title: "New empty course" });
  const summary = (await api("courses"))[0];
  assert.equal(summary.lastLessonId, l.id);
  assert.equal(summary.done, 1);
  const full = await api(course);
  assert.equal(full.title, "New title");
  assert.equal(full.modules[0].title, "Updated module");
  assert.equal(latest(full).title, "Updated lesson");
  assert.equal(latest(full).progress?.seconds, 82);
  const note = await create("notes", {
    title: "Time",
    lesson_id: l.id,
    body: "[1:22](#t=82)",
  });
  await patch("notes/" + note.id, {
    body: "updated",
    modified: note.updated_at,
  });
  await assert.rejects(
    patch("notes/" + note.id, {
      body: "stale",
      modified: "2020-01-01T00:00:00Z",
    }),
    /Conflict/,
  );
  assert.equal((await api("notes"))[0].body, "updated");
  await create("bookmarks", { lesson_id: l.id });
  assert.equal((await api("bookmarks"))[0].lesson_id, l.id);
  const task = await create("tasks", {
    title: "Revise",
    date: "2026-12-25",
    minutes: 25,
    lesson_id: l.id,
  });
  await patch("tasks/" + task.id, { done: true });
  assert.equal((await api("tasks"))[0].done, true);
  await patch("tasks/" + task.id, { done: false });
  const plan = Array.from({ length: 201 }, (_, i) => ({
    title: "Block " + i,
    date: "2026-12-25",
    minutes: 15,
  }));
  assert.equal((await create("planner/apply", plan)).count, 201);
  assert.equal((await api("tasks")).length, 202);
  assert.equal((await create("planner/clear", {})).deleted, 201);
  assert.equal((await api("tasks"))[0].id, task.id);
  await del("tasks/" + task.id);
  assert.deepEqual(await api("tasks"), []);
  await del(lesson);
  assert.equal((await api(course)).modules[0].lessons.length, 1);
  await del(mod);
  assert.equal((await api(course)).modules.length, 0);
  await del(course);
  await assert.rejects(api(course), /not found/i);
});
test("playlist import writes real documents and skips repeated videos", async () => {
  await login();
  const item = { url: "https://youtu.be/abcdefghijk", title: "Python basics" };
  const input = {
    course: { title: "Playlist" },
    modules: [{ title: "Part 1", items: [item, item] }],
  };
  const result = await importStructuredCourse(input);
  assert.equal(result.count, 1);
  assert.equal(
    (await api("courses/" + result.course_id)).modules[0].lessons.length,
    1,
  );
});
test("practice submissions, reviews and preferences survive export", async () => {
  await login();
  await api("preferences", "PATCH", { daily: 42 });
  const p = await create("practice", {
    title: "Boolean?",
    kind: "True/False",
    correct_answer: "True",
  });
  await create("attempts", { practice_id: p.id, answer: "True" });
  assert.equal((await api("attempts"))[0].correct, true);
  await create("attempts", { practice_id: p.id, answer: "False" });
  assert.equal((await api("attempts")).length, 2);
  const deck = await create("decks", { title: "Facts" });
  const card = await create("cards", {
    deck_id: deck.id,
    front: "Q",
    back: "A",
  });
  assert.equal((await api("cards/due")).length, 1);
  await create("cards/" + card.id + "/review", { rating: "good" });
  assert.equal((await api("cards/due")).length, 0);
  const data = await api("users/me/export");
  assert.equal(data.preferences.daily, 42);
  assert.deepEqual(
    data.practice[0].attempts.map((a: { answer: string }) => a.answer).sort(),
    ["False", "True"],
  );
  assert.equal(data.card_reviews[0].rating, "good");
});
test("multi-page cards, attempts, tasks, search and course summary read budget", async () => {
  const root = await login();
  const ownerId = root.id;
  const writer = store.bulkWriter();
  const put = (path: string, data: object) =>
    writer.set(root.firestore.doc(root.path + "/" + path), {
      ownerId,
      ...data,
    });
  const writes = [];
  for (let i = 0; i < 20; i++) {
    writes.push(put("courses/c" + i, { title: "C" + i, archived: false }));
    for (let j = 0; j < 100; j++)
      writes.push(
        put("courses/c" + i + "/lessons/l" + j, {
          title: "L" + j,
          duration: 10,
        }),
      );
  }
  writes.push(put("practice/p", { kind: "True/False", title: "Q" }));
  for (let i = 0; i < 501; i++) {
    const id = String(i).padStart(4, "0");
    writes.push(
      put("cards/" + id, {
        deckId: i === 500 ? "target" : "other",
        front: "Q" + i,
        back: "A",
        due_date: i === 500 ? "2020-01-01" : "2099-01-01",
        suspended: false,
      }),
    );
    writes.push(
      put("practice/p/attempts/" + id, {
        practiceId: "p",
        answer: id,
        correct: true,
      }),
    );
    writes.push(put("tasks/" + id, { title: id, minutes: 1 }));
  }
  await writer.close();
  await Promise.all(writes);
  clearStudyCache();
  Object.assign(readMetrics, { documents: 0, queries: 0, lessons: 0 });
  const [courses, stats] = await Promise.all([
    api("courses"),
    api("analytics"),
    api("tasks"),
  ]);
  console.log("Cold courses + analytics + tasks", readMetrics);
  assert.equal(readMetrics.lessons, 2000);
  assert.equal(courses.length, 20);
  assert.equal(stats.due_cards, 1);
  assert.equal(stats.objective_attempts, 501);
  assert.equal(stats.practice_accuracy, 100);
  await create("notes", { title: "New", body: "text" });
  const before = readMetrics.documents;
  await Promise.all([api("courses"), api("analytics")]);
  assert.equal(
    readMetrics.documents - before,
    1,
    "only the newly saved note needs to be loaded",
  );
  assert.equal(
    readMetrics.lessons,
    2000,
    "a note write must not trigger a full lesson scan",
  );
  assert.equal((await api("cards/due?deck_id=target")).length, 1);
  assert.equal((await api("cards")).length, 501);
  assert.equal((await api("attempts")).length, 501);
  assert.equal((await api("tasks")).length, 501);
  assert.equal((await api("search?q=L99")).length, 20);
  const backup = await api("users/me/export");
  assert.equal(backup.practice[0].attempts.length, 501);
  assert.equal(backup.courses[0].unassignedLessons.length, 100);
});
for (const verified of [true, false])
  test("resumable deletion, verified=" + verified, async () => {
    const root = await login(verified);
    const peer = await account();
    const peerDoc = store.doc("users/" + peer.uid);
    await peerDoc.set({ ownerId: peer.uid });
    await root.set({ ownerId: root.id });
    const nested = root
      .collection("practice")
      .doc("gone")
      .collection("attempts")
      .doc("retained");
    await nested.set({ ownerId: root.id, answer: "private" });
    const device = root.collection("devices").doc("future");
    await device.set({ ownerId: root.id });
    const history = root.collection("feedback").doc("legacy");
    await history.set({ ownerId: root.id });
    const job = store.doc("accountCleanup/" + root.id);
    await job.set({ phase: "data" });
    const headers = {
      Authorization: "Bearer " + (await auth.currentUser!.getIdToken()),
      "X-StudyOS": "1",
    };
    const url = "http://127.0.0.1:4192/api/v1/account";
    assert.equal(
      (await fetch(url, { method: "DELETE", headers: { "X-StudyOS": "1" } }))
        .status,
      401,
    );
    assert.equal(
      (
        await fetch(url, {
          method: "DELETE",
          headers: { Authorization: headers.Authorization },
        })
      ).status,
      403,
    );
    assert.equal((await device.get()).exists, true);
    const exportResponse = await fetch(url + "/attempts", { headers });
    assert.equal(exportResponse.status, 200);
    assert.equal((await exportResponse.json()).attempts[0].answer, "private");
    await job.update({ until: Date.now() + 60000 });
    assert.equal((await fetch(url, { method: "DELETE", headers })).status, 409);
    assert.ok((await history.get()).exists);
    await job.update({ until: 0 });
    const result = await fetch(url, { method: "DELETE", headers });
    assert.equal(result.status, 200, await result.text());
    for (const ref of [root, nested, device, job, history])
      assert.equal((await ref.get()).exists, false);
    assert.ok((await store.doc("accountErased/" + root.id).get()).exists);
    assert.equal((await peerDoc.get()).exists, true);
    await assert.rejects(users.getUser(root.id), {
      code: "auth/user-not-found",
    });
  });

test("saving the same timer twice creates one immutable study session", async () => {
  await login();
  const interval = {
    timer_id: crypto.randomUUID(),
    date: "2026-12-25",
    lesson_id: "lesson",
    seconds: 90,
  };
  await Promise.all([create("sessions", interval), create("sessions", interval)]);
  await create("sessions", interval);
  await assert.rejects(create("sessions", { ...interval, seconds: 91 }));
  assert.equal((await api("sessions")).length, 1);
});

test("cancellation after 400 lessons preserves committed documents and retries only the tail", async () => {
  const root = await login();
  const items = Array.from({ length: 401 }, (_, i) => ({
    url: "https://youtu.be/currio" + String(i).padStart(5, "0"),
    title: "Lesson " + i,
  }));
  let cancel = false;
  const first = await importStructuredCourse(
    { course: { title: "Large" }, modules: [{ title: "One", items }] },
    (p) => {
      if (p.phase === "lessons") cancel = true;
    },
    { isCancelled: () => cancel },
  );
  assert.equal(first.cancelled, true);
  assert.equal(first.count, 400);
  assert.equal(first.failed_count, 1);
  const retry = {
    course_id: first.course_id,
    modules: first.failed_batches.map((b) => ({
      title: b.module_title,
      module_id: b.module_id,
      items: b.items,
    })),
  };
  assert.equal((await importStructuredCourse(retry)).count, 1);
  assert.equal((await importStructuredCourse(retry)).skipped, 1);
  const course = root.collection("courses").doc(first.course_id);
  assert.equal((await course.collection("modules").get()).size, 1);
  assert.equal((await course.collection("lessons").get()).size, 401);
});

test("three recurring study subjects persist 300 minutes per weekday without duplicate or canceled occurrences", async () => {
  await login();
  const common = {kind:"Study",courseId:null,startDate:"2027-01-04",endDate:null,weekdays:[1,2,3,4,5],timeZone:"Asia/Kolkata",reminderMinutes:10,archived:false};
  const routines = [
    {...common,id:"dsa",title:"DSA",startMinute:540,minutes:120},
    {...common,id:"python",title:"Python",startMinute:690,minutes:60},
    {...common,id:"fastapi",title:"FastAPI",startMinute:780,minutes:120},
  ];
  async function generate(routine:object) {
    const from="2027-01-04";
    const preview=await create("routines/preview",{routine,from});
    return create("routines/apply",{routine,from,approved:preview.items.map((item:{id:string})=>item.id)});
  }
  for (const routine of routines) assert.equal((await generate(routine)).count,10);
  const tasks=await api("tasks");
  assert.equal(tasks.length,30);
  assert.equal(tasks.filter((t:{date:string})=>t.date==="2027-01-04").reduce((n:number,t:{minutes:number})=>n+t.minutes,0),300);
  await del("tasks/routine-dsa-2027-01-04");
  assert.equal((await api("tasks")).length,29);
  assert.equal((await generate(routines[0])).count,0);
  assert.equal((await api("tasks")).length,29);
  const backup=await api("users/me/export");
  assert.equal(backup.routines.length,3);
  assert.ok(backup.tasks.some((t:{id:string;cancelled:boolean})=>t.id==="routine-dsa-2027-01-04"&&t.cancelled));
  await patch("routines/dsa",{archived:true});
  await assert.rejects(generate(routines[0]),/archived/);
});

test("deleting a linked course archives its routine and removes its appointments",async()=>{
  await login();
  const course=await create("courses",{title:"Disposable course"});
  const from="2027-01-04";
  const routine={id:"linked",title:"Linked session",courseId:course.id,kind:"Study",startDate:from,endDate:from,weekdays:[1],startMinute:540,minutes:60,timeZone:"Asia/Kolkata",reminderMinutes:0,archived:false};
  const preview=await create("routines/preview",{routine,from});
  assert.equal(preview.items.length,1);
  await create("routines/apply",{routine,from,approved:[preview.items[0].id]});
  await del("courses/"+course.id);
  const backup=await api("users/me/export");
  assert.equal(backup.routines[0].archived,true);
  assert.equal(backup.routines[0].courseId,null);
  assert.equal(backup.tasks.length,0);
  assert.equal(backup.courses.length,0);
});

test("archiving pauses future work without losing tasks, history or exports", async () => {
  await login();
  const course = await create("courses", {title:"Old course"});
  const path = "courses/" + course.id;
  const module = await create(path + "/modules", {title:"Intro"});
  await create("modules/" + module.id + "/lessons", {title:"Video",duration:600});
  const date = "2099-01-05";
  const task = {date, minutes:30, course_id:course.id};
  await create("planner/apply", [{...task,title:"Pending"}]);
  const [open] = await api("tasks");
  assert.equal(open.generated, true);
  const completed = await create("tasks", {...task,title:"Completed",done:true});
  await create("tasks", {date,title:"Applications",kind:"Career",minutes:20});
  await create("tasks", {date,title:"Appointment",kind:"Personal",minutes:15});
  await create("tasks", {date,title:"Independent study",minutes:10});
  const before = await api("analytics");
  assert.equal(before.estimated_remaining_seconds,600);
  assert.equal(before.planned_total_minutes,40);
  await patch(path,{archived:true});
  const active = await api("tasks");
  assert.equal(active.length,4);
  assert.ok(active.some((t:{id:string}) => t.id === completed.id));
  assert.ok(!active.some((t:{id:string}) => t.id === open.id));
  assert.equal((await create("planner/clear", {})).deleted, 0);
  const afterArchive = await api("analytics");
  assert.equal(afterArchive.estimated_remaining_seconds,0);
  assert.equal(afterArchive.planned_total_minutes,10);
  assert.equal((await api("users/me/export")).tasks.length,5);
  await patch(path,{archived:false});
  assert.equal((await api("tasks")).length,5);
  assert.equal((await api("analytics")).planned_total_minutes,40);
});

test("plan preview respects occupied time and leaves overflow unscheduled", async () => {
  await login();
  await patch("preferences", {daily:60, days:[1,2]});
  const course = await create("courses", {title:"Beta planning"});
  const mod = await create("courses/" + course.id + "/modules", {title:"Basics"});
  await create("modules/" + mod.id + "/lessons", {title:"Lecture", duration:5400});
  const start = "2099-01-05";
  await create("tasks", {title:"Existing", date:start, minutes:30, kind:"Study"});
  const preview = (end:string) => create("planner/preview",{course_id:course.id,start,end});
  const short = await preview(start);
  assert.equal(short.unrealistic,true);
  assert.deepEqual(short.items.map((i:{minutes:number}) => i.minutes),[30]);
  const fit = await preview("2099-01-06");
  assert.equal(fit.unrealistic,false);
  assert.deepEqual(fit.items.map((i:{minutes:number}) => i.minutes),[30,60]);
});

test("setup preferences survive reload and invalid partial edits preserve the account", async () => {
  const root = await login();
  await patch("preferences",{daily:90,days:[0,2,6],timezone:"Asia/Kolkata",preferred_subject:"Design",onboarding:"done"});
  await patch("preferences",{auto_next:true});
  for (const invalid of [{days:[]},{days:[1,1]},{daily:0},{daily:1441},{timezone:"Invalid/Zone"}])
    await assert.rejects(patch("preferences",invalid));
  clearStudyCache();
  assert.deepEqual(await api("preferences"),{daily:90,days:[0,2,6],timezone:"Asia/Kolkata",preferred_subject:"Design",onboarding:"done",theme:"dark",auto_next:true,auto_complete:false});
  assert.equal((await root.get()).get("daily"),90);
});

test("fill routine preserves parent capacity, splits lessons and rejects stale or overloaded edits", async () => {
  await login();
  await patch("preferences",{daily:120, days:[1,2]});
  const c = await create("courses",{title:"Algorithms"});
  const m = await create("courses/"+c.id+"/modules",{title:"Search"});
  for (const duration of [1800,7200]) await create("modules/"+m.id+"/lessons",{title:"Lesson "+duration,duration});
  const start="2099-01-05", end="2099-01-06";
  const routine={id:"study",kind:"Study",courseId:c.id,title:"Search",startDate:start,endDate:end,weekdays:[1,2],startMinute:540,minutes:120,timeZone:"Asia/Kolkata",reminderMinutes:10,archived:false};
  const {items}=await create("routines/preview",{routine,from:start});
  await create("routines/apply",{routine,from:start,approved:items.map((t:{id:string})=>t.id)});
  const options={mode:"fill",course_id:c.id,start,end};
  const preview=await create("planner/preview",options);
  assert.deepEqual(preview.items.map((i:{minutes:number})=>i.minutes),[30,90,30]);
  const apply=(rows:object[])=>create("planner/apply",{options,items:rows,fingerprint:preview.fingerprint});
  await assert.rejects(apply([{...preview.items[0],minutes:121}]),/capacity/);
  await assert.rejects(apply([preview.items[0],preview.items[0]]),/repeated/);
  await apply(preview.items);
  await assert.rejects(patch("tasks/"+items[0].id,{course_id:null}),/allocated/);
  await assert.rejects(apply(preview.items),/changed/);
  const tasks=await api("tasks");
  assert.equal(tasks.length,2);
  assert.equal(tasks.find((t:{date:string})=>t.date===start).allocations.length,2);
  assert.equal((await api("analytics")).planned_total_minutes,240);
  assert.equal((await create("planner/preview",options)).items.length,0);
});

test("free capacity and replacement recheck edited dates, completed work and concurrent changes",async()=>{
  await login();
  await patch("preferences",{daily:60,days:[1,2]});
  const c=await create("courses",{title:"Test course"});
  const m=await create("courses/"+c.id+"/modules",{title:"Module"});
  const lesson=await create("modules/"+m.id+"/lessons",{title:"First",duration:1800});
  const start="2099-01-05";
  const options={course_id:c.id,mode:"free",start,end:"2099-01-06"};
  const plan=await create("planner/preview",options);
  const apply=(items:object[])=>create("planner/apply",{items,options,fingerprint:plan.fingerprint});
  await assert.rejects(apply([{...plan.items[0],date:"2099-01-07"}]),/active study/);
  await assert.rejects(apply([{...plan.items[0],minutes:61}]),/capacity/);
  const manual=await create("tasks",{date:start,title:"Practice",minutes:15});
  await assert.rejects(apply(plan.items),/changed/);
  const fresh=await create("planner/preview",options);
  await create("planner/apply",{...fresh,options});
  const replace={...options,mode:"replace"};
  await assert.rejects(create("planner/preview",{...replace,replace_ids:[manual.id]}),/Select a future/);
  const preview=await create("planner/preview",replace);
  assert.equal(preview.replaceIds.length,1);
  await assert.rejects(create("planner/apply",{...preview,options:replace}),/Select which/);
  await create("planner/apply",{...preview,options:{...replace,replace_ids:preview.replaceIds}});
  const rows=await api("tasks");
  assert.equal(rows.length,2);
  assert.ok(rows.some((row:{id:string})=>row.id===manual.id));
  const again=await create("planner/preview",replace);
  await create("lessons/"+lesson.id+"/complete",{});
  await assert.rejects(create("planner/apply",{...again,options:{...replace,replace_ids:again.replaceIds}}),/changed/);
});

test("explicit archive transfer preserves completed blocks and moves only future open routine blocks",async()=>{
  await login();
  const source=await create("courses",{title:"Old"});
  const target=await create("courses",{title:"New"});
  const from="2099-01-05";
  const routine={id:"weekday",kind:"Study",courseId:source.id,title:"Reading",startDate:from,endDate:"2099-01-06",weekdays:[1,2],startMinute:540,minutes:60,timeZone:"UTC",reminderMinutes:null,archived:false};
  const {items}=await create("routines/preview",{routine,from});
  await create("routines/apply",{routine,from,approved:items.map((t:{id:string})=>t.id)});
  await patch("tasks/"+items[0].id,{done:true});
  await patch("courses/"+source.id,{archived:true,transfer_to:target.id});
  assert.equal((await api("routines"))[0].courseId,target.id);
  const tasks=await api("tasks");
  assert.equal(tasks.find((t:{done:boolean})=>t.done).course_id,source.id);
  assert.equal(tasks.find((t:{done:boolean})=>!t.done).course_id,target.id);
});

test("moving a lesson across modules keeps its ID, bookmark and playback progress", async()=>{
  await login();
  const course = await create("courses",{title:"Move study"});
  const path = "courses/"+course.id;
  const a = await create(path+"/modules",{title:"Original"});
  const b = await create(path+"/modules",{title:"Destination"});
  const lesson = await create("modules/"+a.id+"/lessons",{title:"Move me"});
  await api("lessons/"+lesson.id+"/progress","PUT",{seconds:37,course_id:course.id});
  await create("bookmarks",{lesson_id:lesson.id});
  const before = await api(path);
  await api(path+"/outline","PUT",{
    previous:{[a.id]:[lesson.id],[b.id]:[]}, modules:{[a.id]:[],[b.id]:[lesson.id]},
    version:before.version, remove:[],
  });
  const after = await api(path);
  assert.equal(after.modules[0].lessons.length,0);
  assert.equal(after.modules[1].lessons[0].id,lesson.id);
  assert.equal(after.modules[1].lessons[0].progress.seconds,37);
  assert.equal((await api("bookmarks"))[0].lesson_id,lesson.id);
});

test("simultaneous recovery shares the profile revision and reads owner workload", async () => {
  const root = await login();
  await root.update({ daily: 60, days: [0,1,2,3,4,5,6], timezone: "Asia/Kolkata" });
  const date = "2099-01-01";
  const tasks = root.collection("tasks");
  // Legacy tasks with no optional timing fields, plus completed revision capacity.
  for (const id of ["first", "second", "revision"]) {
    await tasks.doc(id).set({
      ownerId: root.id, title: id, date: id === "revision" ? date : "2020-01-01",
      kind: id === "revision" ? "Revision" : "Study", minutes: 30,
      done: id === "revision", createdAt: new Date(), updatedAt: new Date(),
    });
  }
  const recover = (id: string) => create("planner/recover-batch", {
    action: "distribute", items: [{ id, date, expected_date: "2020-01-01", expected_minutes: 30 }],
  });
  const results = await Promise.all(["first", "second"].map(recover));
  assert.deepEqual(results.flatMap(r => r.failed), []);
  const moved = results.flatMap(r => r.recovered);
  assert.equal(moved.length, 1);
  assert.equal(results.flatMap(r => r.unscheduled).length, 1);
  assert.equal((await tasks.where("date", "==", date).get()).size, 2);
  assert.equal((await recover(moved[0])).changed.length, 1);
  const other = moved[0] === "first" ? "second" : "first";
  await tasks.doc(other).update({ minutes: 31 });
  assert.equal((await recover(other)).changed.length, 1);
  assert.equal((await tasks.doc(other).get()).get("date"), "2020-01-01");
});

test("Auth emulator verifies email, resets password and rejects reused recovery codes", async () => {
  const { applyActionCode, confirmPasswordReset, reload, sendEmailVerification,
    sendPasswordResetEmail, verifyPasswordResetCode } = await import("firebase/auth");
  const person = await account(false);
  const { user } = await signInWithEmailAndPassword(auth, person.email, person.password);
  async function code(type: string) {
    const response = await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-currio/oobCodes");
    const {oobCodes} = await response.json();
    const action = oobCodes.find((entry: {email:string; requestType:string}) =>
      entry.email === person.email && entry.requestType === type);
    assert.ok(action, "Missing emulator action: " + type);
    return action.oobCode;
  }
  assert.equal(user.emailVerified, false);
  await sendEmailVerification(user);
  await applyActionCode(auth, await code("VERIFY_EMAIL"));
  await reload(user);
  assert.equal(user.emailVerified, true);
  await signOut(auth);
  assert.equal(auth.currentUser, null);
  await sendPasswordResetEmail(auth, person.email);
  const reset = await code("PASSWORD_RESET");
  assert.equal(await verifyPasswordResetCode(auth, reset), person.email);
  const next = crypto.randomUUID();
  await confirmPasswordReset(auth, reset, next);
  await assert.rejects(verifyPasswordResetCode(auth, reset), {code:"auth/invalid-action-code"});
  await assert.rejects(signInWithEmailAndPassword(auth, person.email, person.password));
  assert.equal((await signInWithEmailAndPassword(auth, person.email, next)).user.uid, person.uid);
});

test("single-date recovery respects occupied minutes, archive state and changed preferences", async () => {
  const root = await login();
  const date = "2099-01-01";
  const original = "2020-01-01";
  await root.update({daily: 30, days: [0,1,2,3,4,5,6]});
  const tasks = root.collection("tasks");
  const props = {ownerId:root.id, kind:"Study", title:"Study", minutes:30, done:false, createdAt:new Date(), updatedAt:new Date()};
  await tasks.doc("target").set({...props, date:original});
  await tasks.doc("busy").set({...props, courseId:"course", date});
  const course = root.collection("courses").doc("course");
  await course.set({ownerId:root.id, archived:false});
  const run = () => create("planner/recover-batch", {
    action:"reschedule", items:[{id:"target",date,expected_date:original}],
  });
  assert.equal((await run()).unscheduled.length, 1);
  await course.update({archived:true});
  await root.update({daily:25});
  assert.equal((await run()).unscheduled.length, 1);
  await root.update({daily:30});
  assert.deepEqual((await run()).recovered, ["target"]);
  assert.equal((await tasks.doc("target").get()).get("date"), date);
});
