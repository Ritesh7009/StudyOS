import { test, after } from "node:test";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import { readFileSync } from "node:fs";
import { projectId } from "./tests/local.ts";
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  collection,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";

const env = await initializeTestEnvironment({
  projectId,
  firestore: {
    host: "127.0.0.1",
    port: 8089,
    rules: readFileSync("firestore.rules", "utf8"),
  },
});
after(() => env.cleanup());
const uid = "owner" + Date.now();
const own = env.authenticatedContext(uid, { email_verified: true }).firestore();
const unverified = env
  .authenticatedContext(uid, { email_verified: false })
  .firestore();
const other = env
  .authenticatedContext("other", { email_verified: true })
  .firestore();
const signedOut = env.unauthenticatedContext().firestore();
const base = "users/" + uid;
const course = base + "/courses/test";
const stamp = serverTimestamp();
const data = {
  ownerId: uid,
  title: "Python",
  description: "",
  category: "General",
  cover: "Alpine",
  difficulty: "Beginner",
  archived: false,
  version: 1,
  createdAt: stamp,
  updatedAt: stamp,
};
test("owner can create, read, list and update a valid course", async () => {
  await assertSucceeds(setDoc(doc(own, course), data));
  await assertSucceeds(getDoc(doc(own, course)));
  await assertSucceeds(
    getDocs(
      query(collection(own, base + "/courses"), where("ownerId", "==", uid)),
    ),
  );
  await assertSucceeds(
    updateDoc(doc(own, course), { title: "Updated", updatedAt: stamp }),
  );
});
for (const [label, actor] of [
  ["anonymous", signedOut],
  ["another account", other],
] as const) {
  test(label + " cannot read, list, create, edit or delete", async () => {
    await assertFails(getDoc(doc(actor, course)));
    await assertFails(
      getDocs(
        query(
          collection(actor, base + "/courses"),
          where("ownerId", "==", uid),
        ),
      ),
    );
    await assertFails(setDoc(doc(actor, course + "2"), data));
    await assertFails(
      updateDoc(doc(actor, course), { title: "Changed", updatedAt: stamp }),
    );
    await assertFails(deleteDoc(doc(actor, course)));
  });
}
test("unverified users can read their own data but cannot write content", async () => {
  await assertSucceeds(getDoc(doc(unverified, course)));
  await assertFails(setDoc(doc(unverified, course + "3"), data));
});
for (const [label, patch] of Object.entries({
  spoofed: { ownerId: "other" },
  unexpected: { isAdmin: true },
  timestamp: { createdAt: new Date(0) },
  type: { title: 123 },
  oversize: { title: "z".repeat(201) },
})) {
  test("rejects " + label + " on create and update", async () => {
    await assertFails(setDoc(doc(own, course + label), { ...data, ...patch }));
    await assertFails(
      updateDoc(doc(own, course), { ...patch, updatedAt: stamp }),
    );
  });
}
test("invalid IDs, overfull paths and orphan modules are rejected", async () => {
  await assertFails(setDoc(doc(own, course + "x".repeat(200)), data));
  const path = {
    ownerId: uid,
    title: "Study",
    description: "",
    courses: [],
    prerequisites: "",
    milestones: "",
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(own, base + "/paths/p"), path));
  await assertFails(
    setDoc(doc(own, base + "/paths/q"), {
      ...path,
      courses: Array(51).fill("c"),
    }),
  );
  const mod = {
    ownerId: uid,
    title: "M",
    courseId: "test",
    position: 0,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(own, course + "/modules/m"), mod));
  await assertFails(
    setDoc(doc(own, base + "/courses/missing/modules/m"), {
      ...mod,
      courseId: "missing",
    }),
  );
});
test("valid lesson accepted, missing course and mismatched ownership rejected", async () => {
  const lesson = {
    ownerId: uid,
    title: "Lesson",
    courseId: "test",
    moduleId: "m",
    kind: "Text",
    duration: 0,
    required: true,
    position: 0,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(own, course + "/lessons/l"), lesson));
  await assertFails(
    setDoc(doc(own, base + "/courses/missing/lessons/l"), {
      ...lesson,
      courseId: "missing",
    }),
  );
  await assertFails(
    setDoc(doc(own, course + "/lessons/foreign"), {
      ...lesson,
      ownerId: "other",
    }),
  );
  await assertFails(getDoc(doc(other, course + "/lessons/l")));
});
test("attempts and reviews remain immutable and private", async () => {
  for (const rel of ["practice/p/attempts/a", "card_reviews/r"]) {
    const path = base + "/" + rel;
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), path), { ownerId: uid });
    });
    await assertSucceeds(getDoc(doc(own, path)));
    await assertFails(updateDoc(doc(own, path), { rating: "easy" }));
    await assertFails(deleteDoc(doc(own, path)));
    await assertFails(getDoc(doc(other, path)));
  }
});
test("deletion lock is server-only and freezes workspace writes", async () => {
  const path = "accountCleanup/" + uid;
  await assertFails(setDoc(doc(own, path), { phase: "data" }));
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), { phase: "data" });
  });
  await assertFails(deleteDoc(doc(own, path)));
  await assertFails(setDoc(doc(own, course + "4"), data));
});

test("playlist artwork accepts YouTube images only and preserves ownership", async () => {
  const artist = uid + "artwork";
  const artistDb = env
    .authenticatedContext(artist, { email_verified: true })
    .firestore();
  const courseRef = "users/" + artist + "/courses/thumb";
  const valid = { ...data, ownerId: artist };
  const playlistThumbnail = "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg";
  await assertFails(
    setDoc(doc(artistDb, courseRef), {
      ...valid,
      playlistThumbnail: "https://i.ytimg.com.example.org/image",
    }),
  );
  await assertFails(
    setDoc(doc(artistDb, courseRef), {
      ...valid,
      playlistThumbnail,
      usePlaylistCover: "yes",
    }),
  );
  await assertSucceeds(
    setDoc(doc(artistDb, courseRef), {
      ...valid,
      playlistThumbnail,
      usePlaylistCover: true,
    }),
  );
  await assertFails(
    updateDoc(doc(other, courseRef), {
      usePlaylistCover: false,
      updatedAt: stamp,
    }),
  );
  await assertSucceeds(
    updateDoc(doc(artistDb, courseRef), {
      usePlaylistCover: false,
      updatedAt: stamp,
    }),
  );
});

test("timed tasks preserve owner isolation and reject invalid appointment bounds", async () => {
  const student = uid + "schedule";
  const ownDb = env.authenticatedContext(student, { email_verified: true }).firestore();
  const foreignDb = env.authenticatedContext("other", { email_verified: true }).firestore();
  const taskPath = "users/" + student + "/tasks/dsa";
  const task = {
    ownerId: student, title: "DSA", kind: "Study", date: "2027-01-04",
    minutes: 120, done: false, startMinute: 540, timeZone: "Asia/Kolkata",
    reminderMinutes: 10, createdAt: stamp, updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, taskPath), task));
  await assertFails(getDoc(doc(foreignDb, taskPath)));
  for (const invalid of [
    { startMinute: -1 }, { startMinute: 1400 }, { minutes: 0 },
    { date: null }, { timeZone: null }, { reminderMinutes: -5 },
    { startMinute: 30.5 }, { ownerId: "other" },
  ]) await assertFails(updateDoc(doc(ownDb, taskPath), { ...invalid, updatedAt: stamp }));
  await assertSucceeds(updateDoc(doc(ownDb, taskPath), {
    date: null, startMinute: null, timeZone: null, reminderMinutes: null, updatedAt: stamp
  }));
  await assertSucceeds(setDoc(doc(ownDb, taskPath + "legacy"), {
    ownerId: student, title: "Legacy", kind: "Study", minutes: 25, done: false,
    createdAt: stamp, updatedAt: stamp
  }));
});

test("routine templates are private, bounded and archivable", async () => {
  const student = uid + "routine";
  const ownDb = env.authenticatedContext(student, {email_verified:true}).firestore();
  const foreign = env.authenticatedContext("other", {email_verified:true}).firestore();
  const path = "users/" + student + "/routines/dsa";
  const routine = {ownerId:student,title:"DSA",kind:"Study",courseId:null,startDate:"2027-01-04",endDate:null,
    weekdays:[1,2,3,4,5],startMinute:540,minutes:120,timeZone:"Asia/Kolkata",reminderMinutes:10,
    archived:false,createdAt:stamp,updatedAt:stamp};
  await assertSucceeds(setDoc(doc(ownDb,path),routine));
  await assertFails(getDoc(doc(foreign,path)));
  for (const patch of [{weekdays:[]},{weekdays:[7]},{minutes:1500},{ownerId:"other"},{startMinute:1440}])
    await assertFails(updateDoc(doc(ownDb,path),{...patch,updatedAt:stamp}));
  await assertSucceeds(updateDoc(doc(ownDb,path),{archived:true,updatedAt:stamp}));
  await assertFails(deleteDoc(doc(ownDb,path)));
});

test("mistakes allow verified owner CRUD and block foreign, anonymous, unverified, and invalid writes", async () => {
  const student = uid + "mistakes";
  const ownDb = env.authenticatedContext(student, { email_verified: true }).firestore();
  const unvDb = env.authenticatedContext(student, { email_verified: false }).firestore();
  const foreignDb = env.authenticatedContext("other", { email_verified: true }).firestore();
  const mPath = "users/" + student + "/mistakes/m1";
  const mistake = {
    ownerId: student,
    title: "Two Sum duplicate index",
    question: "Return two indices summing to target",
    attempted_answer: "Reused same index",
    correct_answer: "Store seen values in hashmap",
    explanation: "Check before inserting current element",
    category: "Missed edge case",
    custom_category: "",
    courseId: null,
    lessonId: null,
    practiceId: null,
    topic: "Arrays",
    difficulty: "Easy",
    confidence: "low",
    next_review: "2027-01-05",
    resolved: false,
    fingerprint: "two sum duplicate index|arrays|missed edge case",
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, mPath), mistake));
  await assertSucceeds(getDoc(doc(ownDb, mPath)));
  await assertSucceeds(
    getDocs(query(collection(ownDb, "users/" + student + "/mistakes"), where("ownerId", "==", student))),
  );
  await assertSucceeds(updateDoc(doc(ownDb, mPath), { resolved: true, updatedAt: stamp }));
  await assertSucceeds(updateDoc(doc(ownDb, mPath), { resolved: false, confidence: "high", updatedAt: stamp }));
  for (const invalid of [
    { ownerId: "other" },
    { category: "Invalid category" },
    { confidence: "certain" },
    { resolved: "yes" },
    { title: "" },
    { createdAt: new Date(0) },
    { extraField: true },
  ]) {
    await assertFails(updateDoc(doc(ownDb, mPath), { ...invalid, updatedAt: stamp }));
  }
  await assertFails(setDoc(doc(unvDb, mPath + "u"), mistake));
  await assertSucceeds(getDoc(doc(unvDb, mPath)));
  await assertFails(getDoc(doc(foreignDb, mPath)));
  await assertFails(
    getDocs(query(collection(foreignDb, "users/" + student + "/mistakes"), where("ownerId", "==", student))),
  );
  await assertFails(updateDoc(doc(foreignDb, mPath), { resolved: true, updatedAt: stamp }));
  await assertFails(deleteDoc(doc(foreignDb, mPath)));
  await assertFails(getDoc(doc(signedOut, mPath)));
  await assertSucceeds(deleteDoc(doc(ownDb, mPath)));
});

test("private beta feedback enforces sanitized routes and strict owner-only access", async () => {
  const student = uid + "feedback";
  const ownDb = env.authenticatedContext(student, { email_verified: true }).firestore();
  const unvDb = env.authenticatedContext(student, { email_verified: false }).firestore();
  const foreignDb = env.authenticatedContext("other", { email_verified: true }).firestore();
  const fPath = "users/" + student + "/feedback/f1";
  const item = {
    ownerId: student,
    title: "Mobile timer placement",
    description: "Verify spacing above bottom nav on 360px.",
    category: "Visual problem",
    priority: "medium",
    route: "/planner",
    repro_steps: "Open Quick Study on a narrow screen.",
    resolved: false,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, fPath), item));
  await assertSucceeds(getDoc(doc(ownDb, fPath)));
  await assertSucceeds(
    getDocs(query(collection(ownDb, "users/" + student + "/feedback"), where("ownerId", "==", student))),
  );
  await assertSucceeds(updateDoc(doc(ownDb, fPath), { resolved: true, priority: "low", updatedAt: stamp }));
  for (const invalid of [
    { ownerId: "other" },
    { route: "/planner?token=secret" },
    { route: "/planner#frag" },
    { route: "planner" },
    { route: "/" + "a".repeat(160) },
    { category: "Unknown" },
    { priority: "urgent" },
    { createdAt: new Date(0) },
    { unexpected: 1 },
  ]) {
    await assertFails(updateDoc(doc(ownDb, fPath), { ...invalid, updatedAt: stamp }));
  }
  await assertFails(setDoc(doc(unvDb, fPath + "u"), item));
  await assertFails(getDoc(doc(foreignDb, fPath)));
  await assertFails(
    getDocs(query(collection(foreignDb, "users/" + student + "/feedback"), where("ownerId", "==", student))),
  );
  await assertFails(updateDoc(doc(foreignDb, fPath), { resolved: true, updatedAt: stamp }));
  await assertFails(deleteDoc(doc(foreignDb, fPath)));
  await assertFails(getDoc(doc(signedOut, fPath)));
  await assertSucceeds(deleteDoc(doc(ownDb, fPath)));
});

test("progress understanding validates enum values, supports null, and preserves legacy docs", async () => {
  const student = uid + "understanding";
  const ownDb = env.authenticatedContext(student, { email_verified: true }).firestore();
  const foreignDb = env.authenticatedContext("other", { email_verified: true }).firestore();
  const pPath = "users/" + student + "/progress/l1";
  const legacy = {
    ownerId: student,
    courseId: "c1",
    lessonId: "l1",
    seconds: 42,
    ended: false,
    completed: null,
    accessed: "2027-01-04T09:00:00.000Z",
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, pPath), legacy));
  for (const level of ["revisit", "partial", "understood", "independent", null]) {
    await assertSucceeds(updateDoc(doc(ownDb, pPath), { understanding: level, updatedAt: stamp }));
  }
  await assertFails(updateDoc(doc(ownDb, pPath), { understanding: "mastered", updatedAt: stamp }));
  await assertFails(updateDoc(doc(ownDb, pPath), { understanding: 123, updatedAt: stamp }));
  await assertFails(updateDoc(doc(foreignDb, pPath), { understanding: "understood", updatedAt: stamp }));
});

test("Phase 2 rules validate lesson URLs, optional IDs, full weekday list, and card deck existence on move", async () => {
  const student = uid + "p2";
  const ownDb = env.authenticatedContext(student, { email_verified: true }).firestore();
  const sBase = "users/" + student;

  // Profile days must contain only integers 0..6 across every element.
  const profile = {
    ownerId: student,
    name: "Learner",
    email: "learner@example.com",
    daily: 60,
    days: [1, 2, 3, 4, 5],
    auto_complete: true,
    auto_next: true,
    theme: "dark",
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, sBase), profile));
  await assertSucceeds(updateDoc(doc(ownDb,sBase),{timezone:"Asia/Kolkata",preferred_subject:"Design",onboarding:"done",updatedAt:stamp}));
  for (const change of [{days:[]},{days:[1,1]},{daily:1.5},{onboarding:"maybe"},{timezone:" "},{preferred_subject:""}]) {
    await assertFails(updateDoc(doc(ownDb,sBase),{...change,updatedAt:stamp}));
  }
  await assertFails(updateDoc(doc(ownDb, sBase), { days: [1, 99], updatedAt: stamp }));
  await assertFails(updateDoc(doc(ownDb, sBase), { days: [1, "bad"], updatedAt: stamp }));

  // Course and lesson URL/thumbnail scheme validation.
  const cPath = sBase + "/courses/c1";
  await assertSucceeds(setDoc(doc(ownDb, cPath), { ...data, ownerId: student }));
  const validLesson = {
    ownerId: student,
    courseId: "c1",
    moduleId: "m1",
    title: "HTTP Lesson",
    kind: "Video",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    thumbnail: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    duration: 120,
    required: true,
    position: 0,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, cPath + "/lessons/l1"), validLesson));
  await assertSucceeds(updateDoc(doc(ownDb, cPath + "/lessons/l1"), { url: "", thumbnail: null, updatedAt: stamp }));
  await assertFails(updateDoc(doc(ownDb, cPath + "/lessons/l1"), { url: "javascript:alert(1)", updatedAt: stamp }));
  await assertFails(updateDoc(doc(ownDb, cPath + "/lessons/l1"), { thumbnail: "data:text/html,x", updatedAt: stamp }));

  // Optional foreign key validation rejects path-traversal-like strings.
  const notePath = sBase + "/notes/n1";
  const validNote = {
    ownerId: student,
    title: "Study note",
    body: "Hello",
    pinned: false,
    courseId: "c1",
    lessonId: null,
    createdAt: stamp,
    updatedAt: stamp,
  };
  await assertSucceeds(setDoc(doc(ownDb, notePath), validNote));
  await assertFails(updateDoc(doc(ownDb, notePath), { courseId: "../other", updatedAt: stamp }));

  // Moving a card to another deck requires the destination deck to exist.
  await assertSucceeds(setDoc(doc(ownDb, sBase + "/decks/d1"), { ownerId: student, title: "Deck 1", createdAt: stamp, updatedAt: stamp }));
  await assertSucceeds(setDoc(doc(ownDb, sBase + "/decks/d2"), { ownerId: student, title: "Deck 2", createdAt: stamp, updatedAt: stamp }));
  const cardPath = sBase + "/cards/card1";
  await assertSucceeds(setDoc(doc(ownDb, cardPath), {
    ownerId: student,
    deckId: "d1",
    kind: "qa",
    front: "Q",
    back: "A",
    ease_factor: 2.5,
    interval: 1,
    repetitions: 0,
    lapses: 0,
    due_date: "2026-12-30",
    suspended: false,
    createdAt: stamp,
    updatedAt: stamp,
  }));
  await assertSucceeds(updateDoc(doc(ownDb, cardPath), { deckId: "d2", updatedAt: stamp }));
  await assertFails(updateDoc(doc(ownDb, cardPath), { deckId: "missing-deck", updatedAt: stamp }));
});



test("routine allocations require owner, bounded minutes and an unfinished parent", async () => {
  const student = uid+"blocks";
  const db = env.authenticatedContext(student,{email_verified:true}).firestore();
  const other = env.authenticatedContext("foreign",{email_verified:true}).firestore();
  const path = "users/"+student+"/tasks/routine-course-2099-01-05";
  const ref = doc(db,path);
  await assertSucceeds(setDoc(ref,{ownerId:student,courseId:"course",title:"Study",kind:"Study",minutes:60,
    done:false,date:"2099-01-05",startMinute:540,timeZone:"UTC",createdAt:stamp,updatedAt:stamp}));
  const item={lessonId:"first",title:"Practice",minutes:40};
  const update={allocations:[item],updatedAt:stamp};
  await assertFails(updateDoc(doc(other,path),update));
  await assertFails(updateDoc(ref,{...update,allocations:[item,{...item,lessonId:"other"}]}));
  await assertFails(updateDoc(ref,{...update,allocations:[{...item,minutes:-1}]}));
  await assertSucceeds(updateDoc(ref,update));
  await assertFails(updateDoc(ref,{minutes:10,updatedAt:stamp}));
  await assertSucceeds(updateDoc(ref,{done:true,updatedAt:stamp}));
  await assertFails(updateDoc(ref,{allocations:[],updatedAt:stamp}));
});

test("an issued token cannot recreate a workspace after Auth deletion", async () => {
  const id = uid + "erased";
  const client = env.authenticatedContext(id, { email_verified: true }).firestore();
  const guard = "accountErased/" + id;
  const courseRef = doc(client, "users/" + id + "/courses/test");
  await assertSucceeds(setDoc(courseRef, { ...data, ownerId: id }));
  await assertSucceeds(deleteDoc(courseRef));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), guard), { expiresAt: serverTimestamp() }));
  await assertFails(deleteDoc(doc(client, guard)));
  await assertFails(setDoc(courseRef, { ...data, ownerId: id }));
});
