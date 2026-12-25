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
