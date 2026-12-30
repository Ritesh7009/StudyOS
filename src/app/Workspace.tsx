import { lazy, Suspense, useState, useEffect } from "react";
import {
  Routes,
  Route,
  useNavigate,
  useMatch,
  useLocation,
  Navigate,
} from "react-router-dom";
import {
  BookOpen,
  Code2,
  FilePlus2,
  FileText,
  Layers,
  Link2,
  ListVideo,
  Play,
  Route as RouteIcon,
  Search,
  SunMoon,
  ArrowRight,
} from "lucide-react";
import { motion } from "motion/react";
import Shell, { nav } from "../components/layout/Shell";
import { EASE_CURRIO, SPRING_SNAPPY } from "../components/ui/Motion";
import {
  Modal,
  Loading,
  resolveLightTheme,
  toggleTheme,
} from "../components/ui/common";
import ConfirmDialog from "../components/ui/ConfirmDialog";
import { open, close, useDialog } from "../stores/dialog";
import { CourseForm, LessonForm, ModuleForm } from "../features/courses/Forms";
import { studyToday } from "../lib/date";
import { api, qc, useAuth, useData } from "../services/api";
import useDebounce from "../hooks/useDebounce";
import type { Prefs } from "../lib/preferences";
import NewUserOnboarding, { isNewUserOnboardingPending } from "../features/dashboard/NewUserOnboarding";
import type { Item, Summary } from "../types";

const List = lazy(() => import("../features/courses/List")),
  Builder = lazy(() => import("../features/courses/Builder")),
  Import = lazy(() => import("../features/courses/Import")),
  Learn = lazy(() => import("../components/player/Learn")),
  Home = lazy(() => import("../features/dashboard/Home")),
  Notes = lazy(() => import("../features/notes/Notes")),
  Editor = lazy(() =>
    import("../features/notes/Notes").then((m) => ({ default: m.Editor })),
  ),
  Paths = lazy(() => import("../features/learning-paths/Paths")),
  PathForm = lazy(() =>
    import("../features/learning-paths/Paths").then((m) => ({
      default: m.PathForm,
    })),
  ),
  Resources = lazy(() => import("../features/resources/Resources")),
  LibraryPage = lazy(() => import("../features/resources/Library")),
  Bookmarks = lazy(() =>
    import("../features/resources/Resources").then((m) => ({
      default: m.Bookmarks,
    })),
  ),
  Planner = lazy(() => import("../features/planner/Planner")),
  QuickStudy = lazy(() => import("../features/planner/QuickStudy")),
  PracticePage = lazy(() => import("../features/planner/Practice")),
  MistakeNotebook = lazy(() => import("../features/practice/MistakeNotebook")),
  Revision = lazy(() => import("../features/revision/Revision")),
  Analytics = lazy(() => import("../features/analytics/Analytics")),
  BetaFeedback = lazy(() => import("../features/feedback/BetaFeedback")),
  Settings = lazy(() => import("./Settings")),
  Help = lazy(() => import("./Settings").then((m) => ({ default: m.Help })));

type SearchHit = Item & { path: string; kind: string };

const GROUP_LABELS: Record<string, string> = {
  course: "Courses",
  courses: "Courses",
  module: "Modules",
  modules: "Modules",
  lesson: "Lessons",
  lessons: "Lessons",
  "learning path": "Learning paths",
  path: "Learning paths",
  paths: "Learning paths",
  note: "Notes",
  notes: "Notes",
  resource: "Resources",
  resources: "Resources",
  practice: "Practice",
  mistakes: "Mistakes",
  flashcard: "Flashcards",
  flashcards: "Flashcards",
};

const GROUP_ORDER = [
  "Courses",
  "Modules",
  "Lessons",
  "Learning paths",
  "Notes",
  "Resources",
  "Practice",
  "Mistakes",
  "Flashcards",
];

function hitIcon(kind: string) {
  const k = (kind || "").toLowerCase();
  if (k.includes("course")) return <BookOpen />;
  if (k.includes("path")) return <RouteIcon />;
  if (k.includes("note")) return <FileText />;
  if (k.includes("resource")) return <Link2 />;
  if (k.includes("practice")) return <Code2 />;
  if (k.includes("flashcard")) return <Layers />;
  return <Play />;
}

function actionIcon(path: string) {
  if (path === "course") return <FilePlus2 />;
  if (path === "playlist") return <ListVideo />;
  if (path === "multi") return <Layers />;
  if (path === "path") return <RouteIcon />;
  if (path === "note") return <FileText />;
  if (path === "theme") return <SunMoon />;
  if (path === "/practice") return <Code2 />;
  if (path === "/revision") return <Layers />;
  if (path.includes("/learn/")) return <Play />;
  return <ArrowRight />;
}

function Palette({ create }: { create: boolean }) {
  const [v, set] = useState(""),
    [activeIdx, setActiveIdx] = useState(0),
    go = useNavigate(),
    q = useDebounce(v);
  const { data, error } = useData<SearchHit[]>(
    "search?q=" + encodeURIComponent(q),
    !!q && !create,
  );
  const recent = useData<Summary[]>("courses", !create);
  const actions: [string, string, string?][] = [
    ["Create course from scratch", "course"],
    ["Create course from YouTube playlist", "playlist"],
    ["Create course from multiple playlists & videos", "multi"],
    ["Create learning path", "path"],
    ["Write note", "note"],
    ["Start Quick Study session", "/quick-study"],
    ["Open Library", "/library"],
    ["Open Practice workspace", "/practice"],
    ["Open Mistake Notebook", "/mistakes"],
    ["Open Revision center", "/revision"],
    ["Record beta feedback", "/feedback"],
  ];
  if (!create) {
    actions.push(
      ["Toggle light/dark theme", "theme", "Theme"],
      ...nav.map(([p, t]) => [t, "/" + p, "Go"] as [string, string, string]),
    );
    if (recent.data?.[0]?.lastLessonId)
      actions.unshift([
        "Continue learning",
        "/courses/" +
          recent.data[0].id +
          "/learn/" +
          recent.data[0].lastLessonId,
        "Resume",
      ]);
  }
  function run(path: string) {
    close();
    if (path.startsWith("/")) go(path);
    else if (path === "theme") {
      toggleTheme();
    } else open(path);
  }
  const grouped = (data || []).reduce<Record<string, SearchHit[]>>(
    (acc, item) => {
      const k =
        GROUP_LABELS[(item.kind || "").toLowerCase()] || item.kind || "Other";
      (acc[k] ||= []).push(item);
      return acc;
    },
    {},
  );
  const orderedKinds = [
    ...GROUP_ORDER.filter((k) => grouped[k]?.length),
    ...Object.keys(grouped).filter((k) => !GROUP_ORDER.includes(k)),
  ];
  const filteredActions = actions.filter(([t]) =>
    t.toLowerCase().includes(v.toLowerCase()),
  );

  // Build flat index map for unified keyboard + pointer selection
  const flatItems: { run: () => void }[] = [];
  const searchGroups =
    q && !create
      ? orderedKinds.map((kind) => ({
          kind,
          hits: grouped[kind].map((r) => {
            const idx = flatItems.length;
            flatItems.push({ run: () => run(r.path) });
            return { r, idx };
          }),
        }))
      : [];
  const indexedActions = filteredActions.map(([label, path, hint]) => {
    const idx = flatItems.length;
    flatItems.push({ run: () => run(path) });
    return { label, path, hint, idx };
  });

  useEffect(() => {
    setActiveIdx(0);
  }, [v, create, data?.length]);

  const clampedIdx = flatItems.length
    ? Math.min(activeIdx, flatItems.length - 1)
    : -1;

  function moveFocus(delta: number) {
    if (!flatItems.length) return;
    setActiveIdx((i) => (i + delta + flatItems.length) % flatItems.length);
  }

  return (
    <Modal title={create ? "Create" : "Search workspace"} close={close}>
      {!create && (
        <span className="input cmd-search-input">
          <Search aria-hidden="true" />
          <input
            autoFocus
            value={v}
            placeholder="Search courses, lessons, notes, flashcards, practice…"
            aria-label="Search workspace"
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                moveFocus(1);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                moveFocus(-1);
              } else if (e.key === "Enter" && clampedIdx >= 0) {
                e.preventDefault();
                flatItems[clampedIdx]?.run();
              }
            }}
            onChange={(e) => set(e.target.value)}
          />
          {v && (
            <button
              type="button"
              className="cmd-clear-btn"
              onClick={() => set("")}
              aria-label="Clear search"
            >
              Clear
            </button>
          )}
        </span>
      )}
      <div
        className="cmd-list fx-edge-scroll stack !gap-1 max-h-[56vh] overflow-y-auto"
        role="listbox"
        aria-label={create ? "Create options" : "Search results and commands"}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            moveFocus(1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            moveFocus(-1);
          }
        }}
      >
        {error && <p role="alert">{error.message}</p>}
        {q && !create && orderedKinds.length === 0 && data && (
          <div className="cmd-empty">
            <small>No matching records for “{q}”.</small>
            <div className="row wrap !gap-2">
              <button
                type="button"
                className="cmd-empty-chip"
                onClick={() => run("note")}
              >
                Write a note
              </button>
              <button
                type="button"
                className="cmd-empty-chip"
                onClick={() => run("course")}
              >
                Create a course
              </button>
            </div>
          </div>
        )}
        {searchGroups.map(({ kind, hits }) => (
          <div key={kind}>
            <div className="cmd-group-label">{kind}</div>
            {hits.map(({ r, idx }) => {
              const active = idx === clampedIdx;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={"cmd-item" + (active ? " is-active" : "")}
                  key={r.kind + "-" + r.id}
                  onPointerEnter={() => setActiveIdx(idx)}
                  onFocus={() => setActiveIdx(idx)}
                  onClick={() => run(r.path)}
                >
                  {active && (
                    <motion.span
                      layoutId="cmd-active-pill"
                      className="cmd-active-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  {hitIcon(r.kind)}
                  <span className="truncate grow">{r.title}</span>
                  <small className="cmd-item-kind">{r.kind}</small>
                </button>
              );
            })}
          </div>
        ))}
        {indexedActions.length > 0 && (
          <div>
            {!create && (
              <div className="cmd-group-label">
                {q ? "Commands" : "Quick actions"}
              </div>
            )}
            {indexedActions.map(({ label, path, hint, idx }) => {
              const active = idx === clampedIdx;
              return (
                <button
                  type="button"
                  role="option"
                  aria-selected={active}
                  key={path}
                  className={"cmd-item" + (active ? " is-active" : "")}
                  onPointerEnter={() => setActiveIdx(idx)}
                  onFocus={() => setActiveIdx(idx)}
                  onClick={() => run(path)}
                >
                  {active && (
                    <motion.span
                      layoutId="cmd-active-pill"
                      className="cmd-active-pill"
                      transition={SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  {actionIcon(path)}
                  <span className="truncate grow">{label}</span>
                  {hint && <span className="cmd-item-badge">{hint}</span>}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="cmd-hints" aria-hidden="true">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> Navigate
        </span>
        <span>
          <kbd>↵</kbd> Open
        </span>
        <span>
          <kbd>Esc</kbd> Close
        </span>
      </div>
    </Modal>
  );
}

function StudioLink() {
  const { mode, ctx } = useDialog();
  const nav = useNavigate();
  useEffect(() => {
    const query = new URLSearchParams({ method: mode });
    if (ctx.course) query.set("course", ctx.course.id);
    if (ctx.module) query.set("module", ctx.module.id);
    close();
    nav("/courses/import?" + query);
  }, [mode, ctx, nav]);
  return null;
}

function Dialogs() {
  const mode = useDialog((s) => s.mode);
  const hasCourse = useDialog((s) => Boolean(s.ctx.course));
  switch (mode) {
    case "create":
    case "search":
      return <Palette create={mode === "create"} />;
    case "course":
      return hasCourse ? <CourseForm /> : <Import scratch />;
    case "lesson":
      return <LessonForm />;
    case "module":
      return <ModuleForm />;
    case "playlist":
    case "video":
    case "multi":
      return <StudioLink />;
    case "path":
      return <PathForm close={close} />;
    case "note":
      return <Editor close={close} />;
    default:
      return null;
  }
}

import {
  DashboardSkeleton,
  CoursesSkeleton,
  BuilderSkeleton,
  LearnSkeleton,
  NotesSkeleton,
  AnalyticsSkeleton,
  ListPageSkeleton,
  ImportStudioSkeleton,
} from "../components/ui/Skeletons";

function RouteSkeleton() {
  const path = useLocation().pathname;
  if (path === "/") return <DashboardSkeleton />;
  if (path === "/courses") return <CoursesSkeleton />;
  if (path === "/courses/import") return <ImportStudioSkeleton />;
  if (path.startsWith("/courses/")) return <BuilderSkeleton />;
  if (path === "/notes") return <NotesSkeleton />;
  if (path === "/analytics") return <AnalyticsSkeleton />;
  const kinds = [
    "planner",
    "revision",
    "practice",
    "resources",
    "bookmarks",
    "paths",
    "settings",
    "help",
  ] as const;
  return <ListPageSkeleton kind={kinds.find((k) => path === "/" + k)} />;
}

export default function Workspace() {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !useDialog.getState().mode &&
        !document.querySelector('[role="dialog"], [role="menu"]') &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        open("search");
      }
    }
    function onStorage(e: StorageEvent) {
      if (e.key === "theme") {
        document.documentElement.classList.toggle(
          "light",
          resolveLightTheme(e.newValue),
        );
        window.dispatchEvent(new Event("studyos:theme"));
      }
    }
    window.addEventListener("keydown", key);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  const studio = useMatch("/courses/import");
  const learning = useMatch("/courses/:id/learn/:lid");
  const loc = useLocation();
  const uid = useAuth((s) => s.user?.id);
  const prefs = useData<Prefs>("preferences").data;
  useEffect(() => {
    let last = studyToday(prefs?.timezone);
    const checkDay = () => {
      const today = studyToday(prefs?.timezone);
      if (today === last) return;
      last = today;
      void qc.invalidateQueries();
    };
    const interval = window.setInterval(checkDay, 30000);
    document.addEventListener("visibilitychange", checkDay);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", checkDay);
    };
  }, [prefs?.timezone]);
  const [setupUid, setSetupUid] = useState<string>();
  useEffect(() => {
    const openSetup = (event: Event) => {
      if (uid && (event as CustomEvent).detail === uid) setSetupUid(uid);
    };
    if (uid && prefs) {
      const localPending = isNewUserOnboardingPending(uid);
      if (!prefs.onboarding && localPending) {
        setSetupUid(uid);
        // Local setup remains available if this account marker cannot sync.
        void api("preferences","PATCH",{onboarding:"pending"}).catch(()=>undefined);
      } else if (prefs.onboarding === "pending") {
        try {
          if (localStorage.getItem("currio:new-user-onboarding:"+uid) !== "done") setSetupUid(uid);
        } catch { setSetupUid(uid); }
      }
    }
    window.addEventListener("currio:setup", openSetup);
    return () => window.removeEventListener("currio:setup", openSetup);
  }, [uid, prefs]);
  return (
    <>
      <ConfirmDialog />
      {uid && setupUid === uid && prefs && (
        <NewUserOnboarding key={uid} prefs={prefs} uid={uid} onClose={() => setSetupUid(undefined)} />
      )}
      <Suspense fallback={<Loading />}>
        <Dialogs />
      </Suspense>
      {studio ? (
        <Suspense fallback={<ImportStudioSkeleton />}>
          <Import key={location.search} />
        </Suspense>
      ) : learning ? (
        <Suspense fallback={<LearnSkeleton />}>
          <Routes>
            <Route path="/courses/:id/learn/:lid" element={<Learn />} />
          </Routes>
        </Suspense>
      ) : (
        <Shell command={open}>
          <Suspense fallback={<RouteSkeleton />}>
            <motion.div
              key={loc.pathname}
              className="route-transition stack"
              initial={{ opacity: 0.72, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, ease: EASE_CURRIO }}
            >
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/courses" element={<List />} />
                <Route path="/courses/:id" element={<Builder preview />} />
                <Route path="/courses/:id/build" element={<Builder />} />
                <Route path="/paths" element={<Paths />} />
                <Route path="/library" element={<LibraryPage />} />
                <Route path="/notes" element={<Notes />} />
                <Route path="/practice" element={<PracticePage />} />
                <Route path="/mistakes" element={<MistakeNotebook />} />
                <Route path="/revision" element={<Revision />} />
                <Route path="/resources" element={<Resources />} />
                <Route path="/bookmarks" element={<Bookmarks />} />
                <Route path="/planner" element={<Planner />} />
                <Route path="/quick-study" element={<QuickStudy />} />
                <Route path="/analytics" element={<Analytics />} />
                <Route path="/feedback" element={<BetaFeedback />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/help" element={<Help />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </motion.div>
          </Suspense>
        </Shell>
      )}
    </>
  );
}
