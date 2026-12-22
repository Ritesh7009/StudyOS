import { lazy, Suspense, useState, useEffect } from "react";
import {
  Routes,
  Route,
  useNavigate,
  useMatch,
  Navigate,
} from "react-router-dom";
import Shell, { nav } from "../components/layout/Shell";
import { Modal, Loading, toggleTheme } from "../components/ui/common";
import { open, close, useDialog } from "../stores/dialog";
import { CourseForm, LessonForm, ModuleForm } from "../features/courses/Forms";
import { useData } from "../services/api";
import useDebounce from "../hooks/useDebounce";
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
  Bookmarks = lazy(() =>
    import("../features/resources/Resources").then((m) => ({
      default: m.Bookmarks,
    })),
  ),
  Planner = lazy(() => import("../features/planner/Planner")),
  Analytics = lazy(() => import("../features/analytics/Analytics")),
  Settings = lazy(() => import("./Settings")),
  Help = lazy(() => import("./Settings").then((m) => ({ default: m.Help })));
function Palette({ create }: { create: boolean }) {
  const [v, set] = useState(""),
    go = useNavigate(),
    q = useDebounce(v);
  const { data, error } = useData<(Item & { path: string; kind: string })[]>(
    "search?q=" + encodeURIComponent(q),
    !!q,
  );
  const recent = useData<Summary[]>("courses?limit=1", !create);
  const actions = [
    ["Create course", "course"],
    ["Import playlist", "playlist"],
    ["Add video", "video"],
    ["Create learning path", "path"],
    ["Write note", "note"],
  ];
  if (!create) {
    actions.push(
      ["Toggle theme", "theme"],
      ...nav.map(([p, t]) => [t, "/" + p]),
    );
    if (recent.data?.[0]?.accessed)
      actions.unshift([
        "Continue learning",
        "/courses/" + recent.data[0].id + "/learn/current",
      ]);
  }
  function run(path: string) {
    close();
    if (path.startsWith("/")) go(path);
    else if (path === "theme") {
      toggleTheme();
    } else open(path);
  }
  return (
    <Modal title={create ? "Create" : "Search workspace"} close={close}>
      {!create && (
        <input
          placeholder="Search or type a command…"
          aria-label="Search workspace"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "Enter") {
              const first =
                e.currentTarget.nextElementSibling?.querySelector("button");
              if (e.key === "Enter") first?.click();
              else first?.focus();
            }
          }}
          onChange={(e) => set(e.target.value)}
        />
      )}
      <div
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const list = [...e.currentTarget.querySelectorAll("button")];
            list[
              (list.indexOf(e.target as HTMLButtonElement) +
                (e.key === "ArrowUp" ? -1 : 1) +
                list.length) %
                list.length
            ]?.focus();
          }
        }}
      >
        {error && <p role="alert">{error.message}</p>}
        {q &&
          data?.map((r) => (
            <button
              className="line row interactive w-full text-left"
              key={r.id}
              onClick={() => run(r.path)}
            >
              {r.title}
              <small>{r.kind}</small>
            </button>
          ))}
        {actions
          .filter(([t]) => t.toLowerCase().includes(v.toLowerCase()))
          .map(([label, path]) => (
            <button
              key={path}
              className="line row interactive w-full"
              onClick={() => run(path)}
            >
              {label}
            </button>
          ))}
      </div>
    </Modal>
  );
}
function Dialogs() {
  const mode = useDialog((s) => s.mode);
  switch (mode) {
    case "create":
    case "search":
      return <Palette create={mode === "create"} />;
    case "course":
      return <CourseForm />;
    case "lesson":
      return <LessonForm />;
    case "module":
      return <ModuleForm />;
    case "playlist":
    case "video":
      return <Import />;
    case "path":
      return <PathForm close={close} />;
    case "note":
      return <Editor close={close} />;
    default:
      return null;
  }
}
export default function Workspace() {
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !useDialog.getState().mode &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k"
      ) {
        e.preventDefault();
        open("search");
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const learning = useMatch("/courses/:id/learn/:lid");
  return (
    <>
      <Suspense fallback={<Loading />}>
        <Dialogs />
      </Suspense>
      {learning ? (
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/courses/:id/learn/:lid" element={<Learn />} />
          </Routes>
        </Suspense>
      ) : (
        <Shell command={open}>
          <Suspense fallback={<Loading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/courses" element={<List />} />
              <Route path="/courses/:id" element={<Builder preview />} />
              <Route path="/courses/:id/build" element={<Builder />} />
              <Route path="/paths" element={<Paths />} />
              <Route path="/notes" element={<Notes />} />
              <Route path="/resources" element={<Resources />} />
              <Route path="/bookmarks" element={<Bookmarks />} />
              <Route path="/planner" element={<Planner />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/help" element={<Help />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Shell>
      )}
    </>
  );
}
