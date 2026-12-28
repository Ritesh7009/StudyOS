import { readFileSync } from "node:fs";
import { readRoutineExport } from "../src/lib/routineAccess.ts";
import { test } from "node:test";
import { isModuleLoadError } from "../src/lib/reloadWorkspace.ts";
import assert from "node:assert/strict";
import { recentLogin } from "../server/accounts.ts";
import { validateMcqOptions, validateSafeUrl } from "../src/lib/validation.ts";
import { latest, progress, type Full } from "../src/types/index.ts";
test("recent auth rejects stale, future and missing auth_time", () => {
  assert.ok(recentLogin(700, 1000000));
  for (const t of [699, 1001, NaN, Infinity])
    assert.equal(recentLogin(t, 1000000), false);
});
test("only the latest visited lesson overrides curriculum order", () => {
  const full = {
    modules: [
      {
        lessons: [
          { id: "1" },
          {
            id: "2",
            progress: {
              accessed: "2026-01-05",
              completed: "2026-01-05",
              seconds: 42,
            },
          },
          { id: "3", progress: { accessed: "2026-01-04" } },
        ],
      },
    ],
  } as Full;
  assert.equal(latest(full).id, "2");
  assert.equal(latest(full).progress?.seconds, 42);
  assert.equal(latest({ modules: [] } as unknown as Full), undefined);
  assert.equal(progress([]).percent, 0);
});
test("reject unsafe URLs and ambiguous answer choices", () => {
  assert.equal(validateSafeUrl("javascript:example").ok, false);
  assert.equal(validateSafeUrl("https://example.org").ok, true);
  assert.ok(validateMcqOptions("True\ntrue").error);
  assert.ok(
    validateMcqOptions(
      Array.from({ length: 11 }, (_, i) => String(i)).join("\n"),
    ).error,
  );
});

import { readCardsCsv } from "../src/features/revision/csv";
import { templates } from "../src/features/learning-paths/templates";
test("CSV preserves quotes and newlines and rejects incomplete rows", () => {
  assert.deepEqual(
    readCardsCsv('Front,Back\r\n"one, two","Say ""yes""\nnow"'),
    [{ front: "one, two", back: 'Say "yes"\nnow', kind: "qa" }],
  );
  for (const invalid of [
    "Front,Back\nX,",
    'Front,Back\n"Open,Answer',
    "Front,Front\n1,2",
  ])
    assert.throws(() => readCardsCsv(invalid));
});
test("roadmap outlines contain real objectives and milestones", () => {
  assert.equal(new Set(templates.map((t) => t.title)).size, 14);
  for (const t of templates)
    assert.ok(
      t.stages.length >= 4 && t.stages.every((stage) => stage.every(Boolean)),
    );
  assert.ok(validateMcqOptions("Red\n\nBlue").error);
});

import { elapsed, paused, type StudyInterval } from "../src/lib/studyClock.ts";
test("study intervals exclude paused time and cap background time at the target", () => {
  const s: StudyInterval = {
    mode: "Focus",
    id: "sample",
    lesson: "a",
    date: "2026-01-01",
    limit: 60000,
    accumulated: 0,
    since: 1000,
  };
  assert.equal(elapsed(s, 500), 0);
  const p = paused(s, 6500);
  assert.equal(elapsed(p, 50000), 5500);
  assert.equal(elapsed({ ...p, since: 50000 }, 51000), 6500);
  assert.equal(elapsed({ ...p, since: 50000 }, 150000), 60000);
});

test("recognizes dynamic module load errors without mistaking data errors for deployment failures",()=>{
  for(const message of ["error loading dynamically imported module: https://currio.ai.studio/assets/firestore-old.js","Failed to fetch dynamically imported module: /assets/Workspace-old.js","Importing a module script failed.","Loading chunk 42 failed.","Unable to preload CSS"]) assert.equal(isModuleLoadError(new Error(message)),true);
  for(const message of ["Missing or insufficient permissions.","Invalid authentication token","NetworkError when attempting to fetch resource."]) assert.equal(isModuleLoadError(new Error(message)),false);
});

test("production rules target the application database and leave emulator configuration separate",()=>{
  const client=JSON.parse(readFileSync("firebase-applet-config.json","utf8"));
  const config=JSON.parse(readFileSync("firebase.production.json","utf8"));
  assert.deepEqual(config.firestore,[{database:client.firestoreDatabaseId,rules:"firestore.rules"}]);
  assert.ok(client.firestoreDatabaseId && client.firestoreDatabaseId !== "(default)");
});
test("routine export distinguishes no routines from inaccessible routines",async()=>{
  assert.deepEqual(await readRoutineExport(async()=>[]),{routines:[]});
  const denied=await readRoutineExport(async()=>{throw Object.assign(new Error("Denied"),{code:"permission-denied"});});
  assert.equal(denied.routines,null);
  assert.deepEqual(denied.omittedCollections,["routines"]);
  await assert.rejects(readRoutineExport(async()=>{throw new Error("offline");}),/offline/);
});
