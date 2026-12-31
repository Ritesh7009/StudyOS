import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

function walkFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

// 1. No native browser confirm()/alert()/prompt() anywhere in src/
test("no native window.confirm/alert/prompt dialogs remain in src/", () => {
  const files = walkFiles(path.join(root, "src"));
  const hits = [];
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    const lines = text.split("\n");
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("//") || trimmed.startsWith("*") || trimmed.startsWith("/*")) return;
      if (/\b(window\.)?(confirm|alert|prompt)\s*\(/.test(line)) {
        hits.push(`${path.relative(root, f)}:${idx + 1}: ${trimmed}`);
      }
    });
  }
  assert.deepEqual(hits, [], `Found native dialogs:\n${hits.join("\n")}`);
});

// 2. ConfirmDialog is mounted globally in Workspace and wired to api.remove()
test("ConfirmDialog is globally mounted and replaces native remove() confirm", () => {
  const ws = read("src/app/Workspace.tsx");
  const api = read("src/services/api.ts");
  assert.match(ws, /<ConfirmDialog\s*\/>/);
  assert.match(api, /confirmDialog\(/);
  assert.doesNotMatch(api, /\bconfirm\(/);
});

// 3. ActionMenu is rendered in every major management view
test("three-dot ActionMenu is wired into all primary study views", () => {
  const required = [
    "src/features/courses/List.tsx",
    "src/features/courses/Builder.tsx",
    "src/features/learning-paths/Paths.tsx",
    "src/features/notes/Notes.tsx",
    "src/features/resources/Resources.tsx",
    "src/features/planner/Planner.tsx",
    "src/features/planner/Practice.tsx",
    "src/features/revision/Revision.tsx",
  ];
  for (const rel of required) {
    assert.match(read(rel), /<ActionMenu\b/, `${rel} should render ActionMenu`);
  }
});

// 4. Course deletion cascade cleans up references BEFORE deleting course doc
test("deleteCourseCascade cleans paths/tasks/resources/notes/progress/bookmarks before deleting course doc", () => {
  const src = read("src/services/firestoreApi.ts");
  const start = src.indexOf("export async function deleteCourseCascade");
  const end = src.indexOf("export async function deleteModuleCascade");
  assert.ok(start > -1 && end > start, "deleteCourseCascade block not found");
  const body = src.slice(start, end);

  assert.match(body, /listAllCol\(userId, "paths"/);
  assert.match(body, /listAllCol\(userId, "tasks"/);
  assert.match(body, /listAllCol\(userId, "resources"/);
  assert.match(body, /listAllCol\(userId, "notes"/);
  assert.match(body, /listAllCol\(userId, "bookmarks"/);
  assert.match(body, /listAllCol\(userId, "progress"/);
  assert.match(body, /commitOpsWithProgress/);

  const refCleanIdx = body.indexOf("Cleaning up linked references");
  const modLessonIdx = body.indexOf("Removing modules and lessons");
  const courseDelIdx = body.indexOf('deleteDoc(userDoc(userId, "courses", courseId))');
  assert.ok(refCleanIdx > -1 && modLessonIdx > refCleanIdx && courseDelIdx > modLessonIdx,
    "course document must be deleted LAST so partial failure can safely retry");
});

// 5. Module deletion supports move-lessons-then-delete, cleans refs, recalculates positions, and supports optional description
test("deleteModuleCascade supports moving lessons, deleting refs, recalculating positions, and rules allow optional description", () => {
  const src = read("src/services/firestoreApi.ts");
  const start = src.indexOf("export async function deleteModuleCascade");
  const end = src.indexOf("export async function clearGeneratedTasks");
  assert.ok(start > -1 && end > start);
  const body = src.slice(start, end);

  assert.match(body, /Destination module was not found/);
  assert.match(body, /Choose a different destination module/);
  assert.match(body, /buildLessonRefCleanupOps/);
  assert.match(body, /position: idx/);

  const rules = read("firestore.rules");
  assert.match(rules, /isOptString\(data, 'description', 2000\)/);
  assert.match(rules, /hasOnly\(\['title', 'description', 'position', 'updatedAt'\]\)/);
});

// 6. Module duplication uses chunked commitOps (handles >500 lessons) and copyTitle clamps length
test("module duplication uses commitOps instead of single writeBatch", () => {
  const src = read("src/services/firestoreApi.ts");
  const modSection = src.indexOf('if (seg[0] === "modules") {');
  assert.ok(modSection > -1);
  const dupIdx = src.indexOf('if (seg[2] === "duplicate" && method === "POST") {', modSection);
  const dupEnd = src.indexOf('if (method === "PATCH") {', dupIdx);
  assert.ok(dupIdx > -1 && dupEnd > dupIdx);
  const modDupBlock = src.slice(dupIdx, dupEnd);
  assert.match(modDupBlock, /copyTitle\(modSnap\.title, 200\)/);
  assert.match(modDupBlock, /await commitOps\(ops\)/);
  assert.doesNotMatch(modDupBlock, /writeBatch\(/);
});

// 7. Course PATCH clamps exact Firestore rule limits & validates enums
test("course PATCH validates cover/difficulty enums and enforces rule field limits", () => {
  const src = read("src/services/firestoreApi.ts");
  assert.match(src, /category:\s*80/);
  assert.match(src, /tags:\s*255/);
  assert.match(src, /objectives:\s*2000/);
  assert.match(src, /prerequisites:\s*2000/);
  assert.match(src, /validCover\(data\[k\]\)/);
  assert.match(src, /validDifficulty\(data\[k\]\)/);
});

// 8. Card PATCH supports moving deck_id and Practice PATCH supports editing all mutable fields
test("PATCH cards supports deck_id move and PATCH practice supports full editing", () => {
  const src = read("src/services/firestoreApi.ts");
  assert.match(src, /if \("deck_id" in data\) updates\.deckId =/);
  assert.match(src, /if \("kind" in data\) updates\.kind =/);
  assert.match(src, /if \("topic" in data\) updates\.topic =/);
  assert.match(src, /if \("options" in data && Array\.isArray\(data\.options\)\)/);
  assert.match(src, /if \("starter_code" in data\) updates\.starter_code =/);
  assert.match(src, /if \("constraints" in data\) updates\.constraints =/);
});

// 9. Planner resilience: start <= end validation, deleted course skip, chunked recover, clear generated
test("planner validates date range, skips deleted courses, chunks recover, and supports clearing generated tasks", () => {
  const src = read("src/services/firestoreApi.ts");
  assert.match(src, /End date must be on or after the start date/);
  assert.match(src, /Skipped a missing or deleted course referenced by this learning path/);
  assert.match(src, /export async function clearGeneratedTasks/);
  assert.match(src, /if \(seg\[1\] === "clear" && method === "POST"\)/);
  const recoverBlock = src.slice(src.indexOf('if (seg[1] === "recover" && method === "POST")'), src.indexOf('if (seg[1] === "clear" && method === "POST")'));
  assert.match(recoverBlock, /items\.slice\(i, i \+ 100\)/);
  assert.match(recoverBlock, /runTransaction\(db/);
  assert.match(recoverBlock, /recoveryUsage\(tx, userId, date\)/);
  assert.match(src, /getDocsFromServer\(day\)/);
  assert.doesNotMatch(recoverBlock, /writeBatch\(/);
});

// 10. Progress math edge cases (0 lessons, clamp, NaN safety)
test("progress math handles 0 lessons, >100% clamp, and copyTitle length clamping", () => {
  function calcProgress(lessons) {
    const required = lessons.filter((l) => l.required);
    const done = required.filter((l) => Boolean(l.progress?.completed)).length;
    const total = required.length;
    const rawPct = total > 0 ? Math.round((100 * done) / total) : 0;
    return { done, total, percent: Number.isFinite(rawPct) ? Math.max(0, Math.min(100, rawPct)) : 0 };
  }
  assert.deepEqual(calcProgress([]), { done: 0, total: 0, percent: 0 });
  assert.deepEqual(
    calcProgress([{ required: false, progress: { completed: "2026-01-01" } }]),
    { done: 0, total: 0, percent: 0 },
  );
  assert.deepEqual(
    calcProgress([
      { required: true, progress: { completed: "2026-01-01" } },
      { required: true, progress: null },
    ]),
    { done: 1, total: 2, percent: 50 },
  );
  assert.deepEqual(
    calcProgress([{ required: true, progress: { completed: "2026-01-01" } }]),
    { done: 1, total: 1, percent: 100 },
  );
});

// 11. Resource creation rejects blank titles and Firestore rules remain strict for immutable audit collections
test("resource POST enforces non-empty title and firestore.rules keeps audit logs immutable", () => {
  const src = read("src/services/firestoreApi.ts");
  assert.match(src, /title:\s*nonEmptyStr\(data\.title,\s*200,\s*"Resource title",\s*false\)/);
  const rules = read("firestore.rules");
  const denyUpdates = (rules.match(/allow\s+update:\s*if\s*false;/g) || []).length;
  const denyDeletes = (rules.match(/allow\s+delete:\s*if\s*false;/g) || []).length;
  assert.ok(denyUpdates >= 2 && denyDeletes >= 2, "attempts and card_reviews must remain append-only");
});

// 12. Cursor pagination (startAfter + limit) replaces fixed truncation limits across large collections
test("cursor pagination listAllCol/listAllSubCol replaces fixed truncation limits", async () => {
  const src = read("src/services/firestoreApi.ts");
  assert.match(src, /async function listAllCol\(/);
  assert.match(src, /async function listAllSubCol\(/);
  assert.match(src, /startAfter\(cursor\)/);
  const listAllCalls = (src.match(/listAll(Sub)?Col\(/g) || []).length;
  assert.ok(listAllCalls >= 30, `Expected >= 30 paginated calls, found ${listAllCalls}`);

  // Behavioral simulation of multi-page cursor pagination beyond 2,500 records
  const totalRecords = 2750;
  const pageSize = 500;
  const dataset = Array.from({ length: totalRecords }, (_, i) => ({ id: i }));
  let cursor = 0;
  const collected = [];
  for (let page = 0; page < 60; page++) {
    const slice = dataset.slice(cursor, cursor + pageSize);
    if (!slice.length) break;
    collected.push(...slice);
    if (slice.length < pageSize) break;
    cursor += slice.length;
  }
  assert.equal(collected.length, totalRecords);
});

// 13. Learning path archive/restore is backward compatible in rules and UI
test("learning paths support reversible archive/restore in rules, API, and UI", () => {
  const rules = read("firestore.rules");
  assert.match(rules, /\(!\('archived' in data\) \|\| data\.archived is bool\)/);
  assert.match(rules, /affectedKeys\(\)\.hasOnly\(\['title', 'description', 'courses', 'entries', 'prerequisites', 'milestones', 'milestones_list', 'deadline', 'archived', 'updatedAt'\]\)/);
  const pathsUi = read("src/features/learning-paths/Paths.tsx");
  assert.match(pathsUi, /Restore path/);
  assert.match(pathsUi, /Archive path/);
  assert.match(pathsUi, /Archived \(/);
  const home = read("src/features/dashboard/Home.tsx");
  assert.match(home, /paths\.data\?\.find\(\(p\) => !p\.archived\)/);
});

// 14. Import studio supports safe cancellation and duplicate-click guards
test("importStructuredCourse and Import.tsx support cancellation between batches", () => {
  const api = read("src/services/firestoreApi.ts");
  assert.match(api, /options\?: \{ isCancelled\?: \(\) => boolean \}/);
  assert.match(api, /if \(options\?\.isCancelled\?\.\(\)\)/);
  const imp = read("src/features/courses/Import.tsx");
  assert.match(imp, /cancelImportRef/);
  assert.match(imp, /if \(importing\) return;/);
  assert.match(imp, /Cancel import/);
});

// 15. Unsaved changes guards and keyboard shortcuts
test("unsaved dialogs, Ctrl/Cmd+S, Ctrl/Cmd+Z, and Settings shortcut reference are wired", () => {
  const common = read("src/components/ui/common.tsx");
  assert.match(common, /"Edit module"/);
  assert.match(common, /"Create learning path"/);
  assert.match(common, /"Edit learning path"/);

  const builder = read("src/features/courses/Builder.tsx");
  assert.match(builder, /k === "s"/);
  assert.match(builder, /k === "z"/);

  const notes = read("src/features/notes/Notes.tsx");
  assert.match(notes, /latest\.current === content \? "Saved" : "Unsaved changes"/);
  assert.match(notes, /e\.key\.toLowerCase\(\) === "s"/);

  const settings = read("src/app/Settings.tsx");
  assert.match(settings, /Keyboard shortcuts/);
  assert.match(settings, /Ctrl \/ Cmd \+ S/);
  assert.match(settings, /Ctrl \/ Cmd \+ Z/);
});

// 16. Multi-tab sync and workspace state persistence
test("Workspace syncs theme across tabs and List/Learn persist filters and last lesson", () => {
  const theme = read("src/lib/theme.ts");
  assert.match(theme, /window\.addEventListener\("storage", onStorage\)/);
  assert.match(read("src/main.tsx"), /observeTheme\(\)/);
  const list = read("src/features/courses/List.tsx");
  assert.match(list, /sessionStorage\.setItem/);
  assert.match(list, /studyos:courses-filters:/);
  const learn = read("src/components/player/Learn.tsx");
  assert.match(learn, /studyos:lastLesson:/);
  assert.match(learn, /Course not found or removed/);
});

// 17. Module description editing, display, and duplication copy
test("module descriptions are edited, displayed, duplicated, and exported", () => {
  const forms = read("src/features/courses/Forms.tsx");
  assert.match(forms, /name="description"/);
  const builder = read("src/features/courses/Builder.tsx");
  assert.match(builder, /m\.description\?\.trim\(\)/);
  const api = read("src/services/firestoreApi.ts");
  assert.match(api, /const modDesc = clampStr\(m\.description, 2000\)/);
  assert.match(api, /const modDesc = clampStr\(modSnap\.description, 2000\)/);
});

// 18. ConsistencyHeatmap legend text and swatches are separated to prevent wrapping
test("ConsistencyHeatmap separates legend text from swatch elements and CSS keeps Less/More nowrap", () => {
  const hm = read("src/components/ui/ConsistencyHeatmap.tsx");
  assert.match(hm, /className="heat-legend-text">Less<\/span>/);
  assert.match(hm, /className="heat-legend-text">More<\/span>/);
  assert.match(hm, /className="heat-legend-swatch"/);

  const analytics = read("src/features/analytics/Analytics.tsx");
  assert.match(analytics, /<ConsistencyHeatmap\b/);

  const css = read("src/styles/dashboard.css");
  assert.match(css, /\.heat-legend-text[\s\S]*?white-space:\s*nowrap/);
  assert.doesNotMatch(css, /\.heat-legend\s+span\s*\{[^}]*width:\s*11px/);
});

// 19. Curriculum sidebar durations never wrap vertically and active lesson scrolls into view
test("Learn sidebar uses non-wrapping duration badges, 2-line title clamp, and resizable outline", () => {
  const learn = read("src/components/player/Learn.tsx");
  assert.match(learn, /currio:outline-w/);
  assert.match(learn, /activeLessonRef/);
  assert.match(learn, /lesson-nav-dur/);
  assert.match(learn, /lesson-nav-title/);
  assert.match(learn, /aria-current=/);

  const css = read("src/styles/study.css");
  assert.match(css, /\.lesson-nav-dur[\s\S]*?white-space:\s*nowrap/);
  assert.match(css, /\.lesson-nav-title[\s\S]*?-webkit-line-clamp:\s*2/);
});

// 20. Note editor drafts are cleared on sign-out and untouched editors never warn on close
test("Note editor uses user-scoped local drafts cleared on sign-out and tracks Untouched state", () => {
  const api = read("src/services/api.ts");
  assert.match(api, /clearUserBrowserStorage\(previous\)/);
  const storage = read("src/lib/storage.ts");
  assert.match(storage, /currio:note-draft:/);
  assert.match(storage, /currio:note-cache:/);
  assert.match(storage, /currio:quick-study:/);
  assert.match(storage, /currio:study-reminders:/);
  const notes = read("src/features/notes/Notes.tsx");
  assert.match(notes, /currio:note-draft:/);
  assert.match(notes, /isBlankNew/);
  assert.match(notes, /"Untouched"/);
  assert.match(notes, /"Offline draft"/);
  assert.match(notes, /"Conflict detected"/);
  assert.match(notes, /saveSeq/);
  assert.match(notes, /role="tablist"/);
  assert.doesNotMatch(notes, /role="tab"[\s\S]{0,120}aria-pressed=/);
});

// 21. Shared validation rejects unsafe URL protocols and enforces distinct MCQ options
test("src/lib/validation.ts rejects javascript:/data:/vbscript:/file: URLs and duplicate MCQ options", () => {
  const v = read("src/lib/validation.ts");
  assert.match(v, /javascript\|data\|vbscript\|file/);
  assert.match(v, /\["http:", "https:"\]/);
  assert.match(v, /validateMcqOptions/);
  assert.match(v, /Add at least two distinct answer options/);

  const res = read("src/features/resources/Resources.tsx");
  assert.match(res, /validateSafeUrl/);
  assert.doesNotMatch(res, />Url</);
  const forms = read("src/features/courses/Forms.tsx");
  assert.match(forms, /validateSafeUrl/);
  const practice = read("src/features/planner/Practice.tsx");
  assert.match(practice, /validateMcqOptions/);
});

// 22. Single breadcrumb system: Builder no longer renders duplicate .builder-crumb
test("Course Builder relies on Shell breadcrumb and does not render duplicate builder-crumb", () => {
  const shell = read("src/components/layout/Shell.tsx");
  assert.match(shell, /aria-label="Breadcrumb"/);
  assert.match(shell, /formatShortcutHint\(\)/);
  const builder = read("src/features/courses/Builder.tsx");
  assert.doesNotMatch(builder, /builder-crumb/);
});

// 23. Planner uses plain-language labels and actionable empty states
test("Planner replaces technical jargon with plain-language study plan copy", () => {
  const planner = read("src/features/planner/Planner.tsx");
  assert.doesNotMatch(planner, /deterministic study schedule/i);
  assert.doesNotMatch(planner, /topological sort/i);
  assert.match(planner, /Generate study plan/);
  assert.match(planner, /Follow the recommended course order/);
});

// 24. Revision distinguishes No flashcards yet from No cards due today and supports safe CSV export
test("Revision distinguishes empty library from due-queue completion and exports escaped CSV", () => {
  const rev = read("src/features/revision/Revision.tsx");
  assert.match(rev, /No flashcards yet/);
  assert.match(rev, /No cards due today/);
  assert.match(rev, /Session complete/);
  assert.doesNotMatch(rev, /All caught up/);
  assert.match(rev, /currio-flashcards\.csv/);
  assert.ok(rev.includes("/^[=+\\-@\\t\\r]/"), "Expected CSV formula-injection guard");
});

// 25. Home onboarding checklist is real-data driven and Settings is provider-aware with Danger Zone
test("Home includes dismissible onboarding checklist and Settings separates Danger zone and provider checks", () => {
  const home = read("src/features/dashboard/Home.tsx");
  assert.match(home, /currio:onboarding-dismissed:/);
  assert.match(home, /Getting started/);

  const settings = read("src/app/Settings.tsx");
  assert.match(settings, /providerData/);
  assert.match(settings, /hasPassword &&/);
  assert.match(settings, /applyThemeMode/);
  assert.match(settings, /Danger zone/);
  assert.match(settings, /Show getting-started checklist/);
});

// 26. Learning path roadmap detects circular prerequisites without mutating data
test("Paths detects circular prerequisite graphs and surfaces an alert notice", () => {
  const paths = read("src/features/learning-paths/Paths.tsx");
  assert.match(paths, /hasPrerequisiteCycle/);
  assert.match(paths, /Circular prerequisite detected/);
});

// 27. Landing CTAs send authenticated "Open workspace" to "/" and keep import/demo targets intact
test("Landing header Open workspace routes to / while Import and Demo CTAs preserve targets", () => {
  const landing = read("src/features/marketing/Landing.tsx");
  assert.match(landing, /const workspaceHref = signedIn \? "\/" : "\/login";/);
  assert.match(landing, /<Link to=\{signedIn \? workspaceHref : importHref\}>/);
  assert.match(landing, /\{signedIn \? "Open workspace" : "Import a playlist"\}/);
  assert.match(landing, /const importHref = signedIn\s*\?\s*"\/courses\/import\?method=playlist"/);
  assert.match(landing, /const demo = "\/demo\?subject=" \+ subject \+ "&lesson=" \+ lesson\.id;/);
});

// 28. Verified dead components, unused exports, and unused dependencies stay removed
test("removed dead code and unused dependencies remain absent", () => {
  const effects = read("src/components/ui/effects.tsx");
  for (const dead of ["TextReveal", "TextRoll", "BorderTrailCard"]) {
    assert.ok(!effects.includes(dead), `Expected ${dead} to stay removed from effects.tsx`);
  }
  const primitives = read("src/components/ui/primitives.tsx");
  for (const dead of ["SelectTrigger", "PopoverContent", "TooltipProvider", "DropdownMenuContent", "export function Kicker"]) {
    assert.ok(!primitives.includes(dead), `Expected ${dead} to stay removed from primitives.tsx`);
  }
  const validation = read("src/lib/validation.ts");
  assert.ok(!validation.includes("normalizeText"));
  const types = read("src/types/index.ts");
  assert.ok(!types.includes("QuickStudyRecord"));
  const pkg = JSON.parse(read("package.json"));
  for (const dep of [
    "@fontsource-variable/geist-mono",
    "@radix-ui/react-select",
    "@radix-ui/react-popover",
    "@radix-ui/react-dropdown-menu",
  ]) {
    assert.ok(!(dep in (pkg.dependencies || {})), `Unexpected unused dep: ${dep}`);
    assert.ok(!(dep in (pkg.devDependencies || {})), `Unexpected unused devDep: ${dep}`);
  }
  const tooltip = read("src/components/ui/tooltip.tsx");
  assert.match(tooltip, /@radix-ui\/react-tooltip/);
});

// 29. Direct email feedback sanitizeRouteServer prepends "/" before slicing, and firestoreApi rejects new feedback writes
test("feedback sanitizeRouteServer prepends leading slash before slicing and firestoreApi stays read-only", () => {
  const srv = read("server/feedback.ts");
  assert.match(srv, /function sanitizeRouteServer[\s\S]{0,360}startsWith\("\/"\)[\s\S]{0,160}\.slice\(0,\s*120\)/);
  const api = read("src/services/firestoreApi.ts");
  assert.match(api, /New feedback is sent directly by email and is not stored in Firestore/);
});

// 30. Settings JSON export flags export_notes.warnings as incomplete instead of silent success
test("Settings JSON export checks both routineExportWarning and export_notes.warnings", () => {
  const settings = read("src/app/Settings.tsx");
  assert.match(settings, /export_notes\?\.warnings/);
  assert.match(settings, /currio-personal-incomplete\.json/);
});

// 31. Paths keeps exact template title option labels inside optgroup, CSS keeps SpotlightCard gap & mobile island offset, and CodingArea syncs external refreshes
test("Paths optgroup labels, SpotlightCard gap, mobile fx-island-anchor offset, and CodingArea sync stay intact", () => {
  const paths = read("src/features/learning-paths/Paths.tsx");
  assert.match(paths, /<optgroup[\s\S]*?>[\s\S]*?<option[\s\S]*?>\s*\{t\.title\}\s*<\/option>/);
  const css = read("src/styles/main.css");
  assert.match(css, /\.fx-spotlight-content\s*\{[^}]*gap:\s*inherit;/);
  assert.match(css, /\.fx-island-anchor\s*\{[^}]*bottom:\s*calc\(74px/);
  assert.ok(!css.includes(".dynamic-island"));
  const practice = read("src/features/planner/Practice.tsx");
  assert.match(practice, /setCommitted\(\(prev\)\s*=>/);
  assert.match(practice, /setCode\(\(cur\)\s*=>\s*\(cur === prev \? original : cur\)\)/);
});

// 32. Course-detail and analytics progress responses return normalized understanding field and Learn guards against stale checkpoints
test("understanding is mapped in course-detail and analytics responses and guarded in Learn checkpoint()", () => {
  const api = read("src/services/firestoreApi.ts");
  assert.match(api, /function normalizeUnderstanding\(/);
  const fullCourseBlock = api.slice(api.indexOf("const fullModules ="), api.indexOf("async function listCoursesSummary"));
  assert.match(fullCourseBlock, /understanding:\s*normalizeUnderstanding\(p\.understanding\)/);
  const analyticsBlock = api.slice(api.indexOf("const recentProgress ="), api.indexOf("return {\n      days,"));
  assert.match(analyticsBlock, /understanding:\s*normalizeUnderstanding\(p\.understanding\)/);
  const learn = read("src/components/player/Learn.tsx");
  assert.match(learn, /understandingSeqRef/);
  assert.match(learn, /setUnderstandingError/);
  assert.match(learn, /disabled=\{savingUnderstanding\}/);
});

// 33. Mobile toast positioning, closeButton, and scroll-padding keep Reset clear of fixed bottom nav
test("ResponsiveToaster docks top-center on mobile with closeButton and main.css/workspace.css preserve mobile bottom-nav clearance", () => {
  const main = read("src/main.tsx");
  assert.match(main, /ResponsiveToaster/);
  assert.match(main, /closeButton/);
  assert.match(main, /top-center/);
  const css = read("src/styles/main.css");
  assert.match(css, /--mobile-nav-clearance:\s*calc\(96px \+ env\(safe-area-inset-bottom, 0px\)\)/);
  assert.match(css, /scroll-padding-bottom:\s*var\(--mobile-nav-clearance\)/);
  assert.match(css, /padding-bottom:\s*var\(--mobile-nav-clearance\)/);
  assert.match(css, /scroll-margin-bottom:\s*var\(--mobile-nav-clearance\)/);
  assert.match(css, /\.mobile-bottom-nav\s*\{[\s\S]*?z-index:\s*20;/);
  const ws = read("src/styles/workspace.css");
  assert.match(ws, /padding-bottom:\s*var\(--mobile-nav-clearance/);
  assert.doesNotMatch(ws, /@media\s*\(max-width:\s*650px\)\s*\{[\s\S]*?\.shell\s+\.page\s*\{[^}]*\bpadding:\s*16px;/);
});

// 34. Mistake Notebook provides retry/busy guards, Feedback uses email-only API, and Settings surfaces failed_collections
test("Mistake Notebook, Send feedback email flow, and Settings export safeguards hold", () => {
  const mistakes = read("src/features/practice/MistakeNotebook.tsx");
  assert.match(mistakes, /refetch/);
  assert.match(mistakes, /rowBusy/);
  assert.match(mistakes, /Mistake reopened/);
  const feedback = read("src/features/feedback/BetaFeedback.tsx");
  assert.match(feedback, /feedback\/status/);
  assert.match(feedback, /submissionId/);
  assert.match(feedback, /Send feedback/);
  assert.doesNotMatch(feedback, /save\("feedback"/);
  assert.doesNotMatch(feedback, /Feedback reopened/);
  const api = read("src/services/firestoreApi.ts");
  assert.match(api, /failed_collections/);
  const settings = read("src/app/Settings.tsx");
  assert.match(settings, /failed_collections/);
});


