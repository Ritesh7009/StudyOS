import { BuilderSkeleton } from "../../components/ui/Skeletons";
import { pluralize } from "../../lib/format";
import { useEffect, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Trash2,
  Pencil,
  Plus,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Settings,
  Undo2,
  Redo2,
  FileText,
  ListVideo,
  Link2,
  Video,
  CheckCircle2,
  PlayCircle,
  Copy,
  Code2,
  Bookmark,
  FolderInput,
  Play,
  Circle,
  ChevronsDownUp,
  ChevronsUpDown,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Icon, Modal, time } from "../../components/ui/common";
import { DynamicBreadcrumbBar } from "../../components/ui/flagship";
import ActionMenu from "../../components/ui/ActionMenu";
import { useData, save, remove, qc } from "../../services/api";
import { confirmDialog } from "../../stores/confirm";
import { confirmDeleteModule } from "../../services/actions";
import { deleteModuleCascade } from "../../services/firestoreApi";
import { open } from "../../stores/dialog";
import {
  latest,
  progress,
  type Full,
  type Module,
  type Item,
} from "../../types";
import { Meter } from "./List";

type Order = Record<string, string[]>;

function Sort({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 2 : undefined,
      }}
      className="sort"
    >
      <button
        className="handle"
        {...attributes}
        {...listeners}
        aria-label={"Drag " + label}
      >
        <GripVertical />
      </button>
      {children}
    </div>
  );
}

export default function Builder({ preview = false }: { preview?: boolean }) {
  const { id } = useParams(),
    { data, error } = useData<Full>("courses/" + id);
  if (error && /not found/i.test(error.message)) {
    return (
      <div className="card stack" role="alert">
        <h2>Course not found or removed</h2>
        <p className="text-sm">
          This course may have been deleted or is no longer available.
        </p>
        <Button asChild>
          <Link to="/courses">Back to courses</Link>
        </Button>
      </div>
    );
  }
  if (!data) return <BuilderSkeleton error={error} />;
  return <Editor key={id + String(preview)} c={data} preview={preview} />;
}

function Editor({ c, preview }: { c: Full; preview: boolean }) {
  const nav = useNavigate();
  const [past, back] = useState<Order[]>([]),
    [future, next] = useState<Order[]>([]),
    [busy, set] = useState(false),
    [failed, setFailed] = useState<{
      mods: Order;
      action: string;
      version: number;
    } | null>(null),
    [checked, select] = useState<string[]>([]),
    [fold, collapse] = useState<string[]>([]),
    [target, choose] = useState(""),
    [lessonView, setLessonView] = useState("all"),
    [filter, setFilter] = useState(""),
    [expandedLimits, setExpandedLimits] = useState<Record<string, number>>({}),
    [moveDelMod, setMoveDelMod] = useState<Module | null>(null),
    [moveDelTarget, setMoveDelTarget] = useState(""),
    [moveDelBusy, setMoveDelBusy] = useState(false);
  const bookmarks = useData<Item[]>("bookmarks");
  const practice = useData<{ lesson_id: string | null }[]>("practice");
  const notes = useData<{ lesson_id: string | null }[]>("notes");
  const exercises = new Set(practice.data?.map(p=>p.lesson_id));
  const annotated = new Set(notes.data?.map(n=>n.lesson_id));
  const bookmarkedSet = new Set((bookmarks.data || []).map((b) => b.id));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const path = "/courses/" + c.id,
    modules = c.modules,
    mid = modules.map((m) => m.id),
    lessons = modules.flatMap((m) => m.lessons),
    active = latest(c),
    dest = modules.find((m) => m.id === target) || modules[0];
  const membership = [...mid, ...lessons.map((l) => l.id)].sort().join();
  useEffect(() => {
    back([]);
    next([]);
    select([]);
    setFailed(null);
  }, [membership]);
  const order: Order = Object.fromEntries(
    modules.map((m) => [m.id, m.lessons.map((l) => l.id)]),
  );
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (busy || failed) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, failed]);

  useEffect(() => {
    if (preview) return;
    function onKey(e: KeyboardEvent) {
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "s") {
        e.preventDefault();
        if (!busy && failed && failed.version === c.version)
          void commit(failed.mods, failed.action);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      if ((k === "y" || (k === "z" && e.shiftKey)) && future.length && !busy) {
        e.preventDefault();
        void commit(future.at(-1)!, "redo");
      }
      if (k === "z" && !e.shiftKey && past.length && !busy) {
        e.preventDefault();
        void commit(past.at(-1)!, "undo");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, busy, past, future, failed, order]);

  async function commit(mods: Order, action = "save", del: string[] = []) {
    if (busy) return;
    set(true);
    if (
      await save(
        "courses/" + c.id + "/outline",
        { modules: mods, previous: order, version: c.version, remove: del },
        "PUT",
      )
    ) {
      if (action === "undo") {
        back(past.slice(0, -1));
        next([...future, order]);
      } else if (action === "redo") {
        next(future.slice(0, -1));
        back([...past, order]);
      } else if (action !== "manual") {
        back(del.length ? [] : [...past.slice(-39), order]);
        next([]);
      }
      select([]);
      setFailed(null);
    } else {
      if (!del.length) setFailed({ mods, action, version: c.version });
      await qc.invalidateQueries({ queryKey: ["courses/" + c.id] });
    }
    set(false);
  }
  function move(ids: string[], to: string, index?: number, del = false) {
    const mods: Order = Object.fromEntries(
      mid.map((k) => [k, order[k].filter((i) => !ids.includes(i))]),
    );
    if (!del) mods[to].splice(index ?? mods[to].length, 0, ...ids);
    void commit(mods, "save", del ? ids : []);
  }
  function shift(i: number, j: number) {
    void commit(
      Object.fromEntries(arrayMove(mid, i, j).map((id) => [id, order[id]])),
    );
  }
  function drop({ active, over }: DragEndEvent) {
    if (!over || over.id === active.id) return;
    const a = String(active.id),
      b = String(over.id),
      m = modules.find((m) => m.id === b || order[m.id].includes(b));
    if (!m) return;
    if (mid.includes(a)) shift(mid.indexOf(a), mid.indexOf(m.id));
    else move([a], m.id, m.id === b ? undefined : order[m.id].indexOf(b));
  }

  const q = filter.trim().toLowerCase();

  function block(m: Module, i: number) {
    const matching =
      q && !m.title.toLowerCase().includes(q)
        ? m.lessons.filter(
            (l) =>
              l.title.toLowerCase().includes(q) ||
              l.kind.toLowerCase().includes(q),
          )
        : m.lessons;
    const visibleLessons = matching.filter(l => {
      switch (lessonView) {
        case "pending": return !l.progress?.completed;
        case "bookmarks": return bookmarkedSet.has(l.id);
        case "practice": return exercises.has(l.id);
        case "notes": return annotated.has(l.id);
        case "required": return l.required;
        case "optional": return !l.required;
        default: return true;
      }
    });
    if (!visibleLessons.length && (lessonView !== "all" || (q && !m.title.toLowerCase().includes(q))))
      return null;

    const hidden = !q && lessonView === "all" && fold.includes(m.id);
    const modStats = progress(m.lessons);
    const modDur = m.lessons.reduce((sum, x) => sum + (x.duration || 0), 0);
    const head = (
      <div className="row wrap grow">
        <button
          className="row grow text-left py-2 min-w-0"
          onClick={() =>
            collapse(hidden ? fold.filter((k) => k !== m.id) : [...fold, m.id])
          }
          aria-expanded={!hidden}
        >
          <ChevronDown
            className={hidden ? "-rotate-90 shrink-0" : "shrink-0"}
          />
          {active?.module_id === m.id && <small className="muted">Current</small>}
          <span className="module-index" aria-hidden="true">{i+1}</span>
          <strong className="truncate">{m.title}</strong>
          {!!m.lessons.length && <progress className="module-meter" aria-label={m.title + " progress"} value={modStats.percent} max={100} />}
          <small className="mod-stats shrink-0 tabular">
            {m.lessons.length}
            {modDur > 0 ? " · " + time(modDur) : ""}
            {m.lessons.length > 0 ? " · " + modStats.percent + "%" : ""}
          </small>
        </button>
        {!preview && (
          <div className="row !gap-0">
            <Icon
              title="Move module up"
              disabled={!i || busy}
              onClick={() => shift(i, i - 1)}
            >
              <ArrowUp />
            </Icon>
            <Icon
              title="Move module down"
              disabled={i === mid.length - 1 || busy}
              onClick={() => shift(i, i + 1)}
            >
              <ArrowDown />
            </Icon>
            <ActionMenu
              label={"Actions for module " + m.title}
              items={[
                {
                  label: "Add lesson",
                  icon: <Plus />,
                  onSelect: () => open("lesson", { module: m }),
                },
                {
                  label: "Import playlist",
                  icon: <ListVideo />,
                  onSelect: () => open("playlist", { course: c, module: m }),
                },
                {
                  label: "Edit module",
                  icon: <Pencil />,
                  onSelect: () => open("module", { course: c, module: m }),
                },
                {
                  label: "Duplicate module",
                  icon: <Copy />,
                  disabled: busy,
                  onSelect: async () => {
                    if (await save("modules/" + m.id + "/duplicate", {}))
                      toast.success("Module duplicated");
                  },
                },
                {
                  label: hidden ? "Expand module" : "Collapse module",
                  icon: hidden ? <ChevronsUpDown /> : <ChevronsDownUp />,
                  separatorBefore: true,
                  onSelect: () =>
                    collapse(
                      hidden ? fold.filter((k) => k !== m.id) : [...fold, m.id],
                    ),
                },
                {
                  label: "Delete module",
                  icon: <Trash2 />,
                  destructive: true,
                  separatorBefore: true,
                  onSelect: () => {
                    const others = modules.filter((x) => x.id !== m.id);
                    void confirmDeleteModule(c.id, m, others, () => {
                      setMoveDelTarget(others[0]?.id || "");
                      setMoveDelMod(m);
                    });
                  },
                },
              ]}
            />
          </div>
        )}
      </div>
    );
    const limit = expandedLimits[m.id] || 100;
    const shownLessons = q ? visibleLessons : visibleLessons.slice(0, limit);
    const hiddenCount = q
      ? 0
      : Math.max(0, visibleLessons.length - shownLessons.length);
    return (
      <div key={m.id} id={"mod-" + m.id} className="module">
        {preview ? (
          head
        ) : (
          <Sort id={m.id} label={m.title}>
            {head}
          </Sort>
        )}
        <AnimatePresence initial={false}>
        {!hidden && (
          <motion.div
            key="mod-body"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            style={{ overflow: "hidden" }}
          >
            {m.description?.trim() && (
              <p className="text-sm opacity-80 px-2 pb-2 whitespace-pre-wrap">
                {m.description}
              </p>
            )}
          <SortableContext
            items={shownLessons.map((l) => l.id)}
            strategy={verticalListSortingStrategy}
          >
            {shownLessons.map((l) => {
              const j = m.lessons.indexOf(l);
              const title = (
                <Link
                  title={l.title}
                  className="row grow min-w-0"
                  to={path + "/learn/" + l.id}
                >
                  {l.progress?.completed ? (
                    <CheckCircle2 className="green shrink-0" />
                  ) : l.kind === "YouTube" || l.kind === "External video" ? (
                    <PlayCircle className="shrink-0" />
                  ) : l.kind === "Coding exercise" ? (
                    <Code2 className="shrink-0" />
                  ) : (
                    <FileText className="shrink-0" />
                  )}
                  <span className="truncate">
                    <span>{l.title}</span>
                    <small className="block truncate">
                      {[l.required ? "Required" : "Optional", l.kind, bookmarkedSet.has(l.id) && "Bookmarked", annotated.has(l.id) && "Notes", exercises.has(l.id) && "Practice"].filter(Boolean).join(" · ")}
                    </small>
                    {l.original && l.title !== l.original && (
                      <small className="block">Original · {l.original}</small>
                    )}
                  </span>
                  <span className="grow" />
                  <small className="shrink-0 tabular">
                    {l.duration ? time(l.duration) : l.kind}
                  </small>
                </Link>
              );
              return (
                <div className="line" key={l.id}>
                  {preview ? (
                    title
                  ) : (
                    <Sort id={l.id} label={l.title}>
                      <input
                        aria-label={"Select " + l.title}
                        type="checkbox"
                        checked={checked.includes(l.id)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...checked, l.id]
                              : checked.filter((k) => k !== l.id),
                          )
                        }
                      />
                      {title}
                      <div className="row !gap-0 builder-row-actions">
                        <Icon
                          title="Edit lesson"
                          onClick={() =>
                            open("lesson", { module: m, lesson: l })
                          }
                        >
                          <Pencil />
                        </Icon>
                        <ActionMenu
                          label={"Actions for lesson " + l.title}
                          items={[
                            {
                              label: "Play / open lesson",
                              icon: <Play />,
                              onSelect: () => nav(path + "/learn/" + l.id),
                            },
                            {
                              label: "Edit lesson",
                              icon: <Pencil />,
                              onSelect: () =>
                                open("lesson", { module: m, lesson: l }),
                            },
                            {
                              label: "Duplicate lesson",
                              icon: <Copy />,
                              disabled: busy,
                              onSelect: async () => {
                                if (
                                  await save(
                                    "lessons/" + l.id + "/duplicate",
                                    {},
                                  )
                                )
                                  toast.success(
                                    "Lesson duplicated (progress not copied)",
                                  );
                              },
                            },
                            ...(modules.length > 1
                              ? modules
                                  .filter((other) => other.id !== m.id)
                                  .map((other, oi) => ({
                                    label: "Move to " + other.title,
                                    icon: <FolderInput />,
                                    separatorBefore: oi === 0,
                                    disabled: busy,
                                    onSelect: () => move([l.id], other.id),
                                  }))
                              : []),
                            {
                              label: l.progress?.completed
                                ? "Mark incomplete"
                                : "Mark complete",
                              icon: l.progress?.completed ? (
                                <Circle />
                              ) : (
                                <CheckCircle2 />
                              ),
                              separatorBefore: true,
                              onSelect: () =>
                                save(
                                  "lessons/" +
                                    l.id +
                                    (l.progress?.completed
                                      ? "/reset"
                                      : "/complete"),
                                ),
                            },
                            {
                              label: bookmarkedSet.has(l.id)
                                ? "Remove bookmark"
                                : "Bookmark lesson",
                              icon: <Bookmark />,
                              onSelect: () =>
                                bookmarkedSet.has(l.id)
                                  ? save(
                                      "bookmarks/" + l.id,
                                      undefined,
                                      "DELETE",
                                    )
                                  : save("bookmarks", {
                                      lesson_id: l.id,
                                      title: l.title,
                                    }),
                            },
                            {
                              label: "Move up",
                              icon: <ArrowUp />,
                              disabled: !j || busy,
                              onSelect: () => move([l.id], m.id, j - 1),
                            },
                            {
                              label: "Move down",
                              icon: <ArrowDown />,
                              disabled: j === m.lessons.length - 1 || busy,
                              onSelect: () => move([l.id], m.id, j + 1),
                            },
                            {
                              label: "Delete lesson",
                              icon: <Trash2 />,
                              destructive: true,
                              separatorBefore: true,
                              onSelect: async () => {
                                await remove("lessons/" + l.id, l.title, {
                                  title: "Delete lesson?",
                                  description:
                                    "Removes this lesson, its progress, bookmark, and linked tasks. Independent notes and shared resources are preserved (lesson links are cleared).",
                                  confirmLabel: "Delete lesson",
                                });
                              },
                            },
                          ]}
                        />
                      </div>
                    </Sort>
                  )}
                </div>
              );
            })}
            {hiddenCount > 0 && (
              <div className="row wrap py-2">
                <Button
                  variant="ghost"
                  onClick={() =>
                    setExpandedLimits((prev) => ({
                      ...prev,
                      [m.id]: limit + 100,
                    }))
                  }
                >
                  Show {Math.min(100, hiddenCount)} more ({hiddenCount}{" "}
                  remaining)
                </Button>
                <Button
                  variant="ghost"
                  onClick={() =>
                    setExpandedLimits((prev) => ({
                      ...prev,
                      [m.id]: visibleLessons.length,
                    }))
                  }
                >
                  Show all {visibleLessons.length}
                </Button>
              </div>
            )}
            {!preview ? (
              <div className="stack">
                {!m.lessons.length && (
                  <p className="empty-drop-hint text-xs">
                    Empty module — drag lessons here or add a lesson below.
                  </p>
                )}
                <Button
                  variant="ghost"
                  onClick={() => open("lesson", { module: m })}
                >
                  <Plus />
                  Add lesson
                </Button>
              </div>
            ) : (
              !m.lessons.length && <p className="line">No lessons yet</p>
            )}
          </SortableContext>
          </motion.div>
        )}
        </AnimatePresence>
      </div>
    );
  }

  return (
    <>
      <div className="row wrap">
        <div className="grow min-w-0">
          <h1 className="truncate">{c.title}</h1>
          <small>
            {[
              c.difficulty,
              c.category,
              pluralize(modules.length, "module"),
              lessons.some((l) => l.duration) &&
                time(lessons.reduce((sum, l) => sum + l.duration, 0)),
              c.deadline && "Due " + c.deadline,
              lessons.length > 0 &&
                `${lessons.length} lesson${lessons.length === 1 ? "" : "s"} · ${progress(lessons).percent}% done`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
        <Icon
          title="Course settings"
          onClick={() => open("course", { course: c })}
        >
          <Settings />
        </Icon>
        <Button variant="secondary" asChild>
          <Link to={path + (preview ? "/build" : "")}>
            {preview ? "Edit course" : "Preview course"}
          </Link>
        </Button>
        {preview && active && (
          <Button asChild>
            <Link to={path + "/learn/" + active.id}>
              {active.progress?.accessed ? "Resume" : "Start learning"}
            </Link>
          </Button>
        )}
      </div>
      <DynamicBreadcrumbBar
        title={c.title}
        subtitle={
          lessons.length > 0
            ? `${lessons.length} lesson${lessons.length === 1 ? "" : "s"} · ${progress(lessons).percent}% done`
            : `${pluralize(modules.length, "module")}`
        }
        right={
          <Button variant="secondary" asChild>
            <Link to={path + (preview ? "/build" : "")}>
              {preview ? "Edit course" : "Preview"}
            </Link>
          </Button>
        }
      />
      {preview ? (
        <div className="stack">
          {[
            c.description,
            c.objectives && "Objectives · " + c.objectives,
            c.prerequisites && "Prerequisites · " + c.prerequisites,
          ]
            .filter(Boolean)
            .map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          <Meter {...progress(lessons)} />
        </div>
      ) : (
        <div className="row wrap builder-toolbar">
          <Icon
            title="Undo order"
            disabled={!past.length || busy}
            onClick={() => commit(past.at(-1)!, "undo")}
          >
            <Undo2 />
          </Icon>
          <Icon
            title="Redo order"
            disabled={!future.length || busy}
            onClick={() => commit(future.at(-1)!, "redo")}
          >
            <Redo2 />
          </Icon>
          <small role="status" className="grow">
            {busy ? "Saving…" : failed ? "Unsaved order" : "Saved"}
          </small>
          {failed && (
            <>
              {failed.version === c.version && (
                <Button
                  disabled={busy}
                  onClick={() => commit(failed.mods, failed.action)}
                >
                  Retry save
                </Button>
              )}
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => setFailed(null)}
              >
                Keep server order
              </Button>
            </>
          )}
          {modules.length > 1 && (
            <>
              <Button
                variant="ghost"
                onClick={() =>
                  collapse(fold.length === mid.length ? [] : [...mid])
                }
              >
                {fold.length === mid.length ? (
                  <ChevronsUpDown />
                ) : (
                  <ChevronsDownUp />
                )}
                {fold.length === mid.length ? "Expand all" : "Collapse all"}
              </Button>
              <select
                className="!w-auto max-w-[190px]"
                aria-label="Jump to module"
                value=""
                onChange={(e) => {
                  const id = e.target.value;
                  collapse((prev) => prev.filter((k) => k !== id));
                  setFilter("");
                  requestAnimationFrame(() =>
                    document
                      .getElementById("mod-" + id)
                      ?.scrollIntoView({ block: "start" }),
                  );
                }}
              >
                <option value="" disabled>
                  Jump to module…
                </option>
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </>
          )}
          <Button onClick={() => open("module", { course: c })}>
            <Plus />
            Add module
          </Button>
        </div>
      )}

      {lessons.length > 0 && (
        <div className="row wrap curriculum-filters">
        <select aria-label="Lesson status" value={lessonView} onChange={e=>setLessonView(e.target.value)}>
          <option value="all">All lessons</option><option value="pending">Incomplete</option>
          <option value="bookmarks">Bookmarked</option>
          <option value="notes">With notes</option>
          <option value="practice">With practice</option>
          <option value="required">Required</option><option value="optional">Optional</option>
        </select>
        <input
          placeholder="Filter lessons or types inside this course…"
          aria-label="Filter course lessons"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        </div>
      )}

      {checked.length > 0 && (
        <div className="row wrap bulk-bar">
          <span className="tabular font-medium text-sm">
            {checked.length} selected
          </span>
          <select
            className="!w-auto max-w-full"
            aria-label="Move selected"
            value=""
            onChange={(e) => move(checked, e.target.value)}
          >
            <option value="" disabled>
              Move to…
            </option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              set(true);
              if (
                await save("courses/" + c.id + "/lessons/bulk", {
                  action: "complete",
                  ids: checked,
                })
              ) {
                toast.success(`Marked ${checked.length} lesson(s) complete`);
                select([]);
              }
              set(false);
            }}
          >
            Mark complete
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              set(true);
              if (
                await save("courses/" + c.id + "/lessons/bulk", {
                  action: "reset",
                  ids: checked,
                })
              ) {
                toast.success(`Marked ${checked.length} lesson(s) incomplete`);
                select([]);
              }
              set(false);
            }}
          >
            Mark incomplete
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              set(true);
              if (
                await save("courses/" + c.id + "/lessons/bulk", {
                  action: "unbookmark",
                  ids: checked,
                })
              ) {
                toast.success("Removed bookmarks for selected lessons");
                select([]);
              }
              set(false);
            }}
          >
            Remove bookmarks
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              const ok = await confirmDialog({
                title: "Delete selected lessons?",
                description: `This permanently deletes ${checked.length} selected lesson${checked.length === 1 ? "" : "s"} along with their progress, bookmarks, and linked tasks. Independent notes and shared resources are preserved.`,
                confirmLabel: "Delete lessons",
                destructive: true,
              });
              if (ok) move(checked, "", 0, true);
            }}
          >
            Delete selected
          </Button>
          <Button variant="ghost" onClick={() => select([])}>
            Clear
          </Button>
        </div>
      )}
      <div className={preview ? "" : "columns"}>
        <div className="stack">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={drop}
          >
            <SortableContext items={mid} strategy={verticalListSortingStrategy}>
              {q &&
                !modules.some(
                  (m) =>
                    m.title.toLowerCase().includes(q) ||
                    m.lessons.some((l) =>
                      [l.title, l.kind].some((x) =>
                        x.toLowerCase().includes(q),
                      ),
                    ),
                ) && <p role="status">No matching lessons or modules.</p>}
              {modules.map(block)}
            </SortableContext>
          </DndContext>
          {!modules.length && (
            <div className="card stack">
              <h2>Start your outline</h2>
              <p>Add your first module or import a playlist.</p>
              <Button
                variant="secondary"
                onClick={() => open("module", { course: c })}
              >
                Create module
              </Button>
            </div>
          )}
        </div>
        {!preview && (
          <div className="card stack self-start">
            <h3>Add content</h3>
            {dest && (
              <select
                aria-label="Destination module"
                value={dest.id}
                onChange={(e) => choose(e.target.value)}
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="secondary"
              onClick={() => open("video", { course: c, module: dest })}
            >
              <Video />
              Add video
            </Button>
            <Button
              variant="secondary"
              onClick={() => open("playlist", { course: c, module: dest })}
            >
              <ListVideo />
              Import playlist
            </Button>
            {dest && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => open("lesson", { module: dest })}
                >
                  <FileText />
                  Text lesson
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    open("lesson", { module: dest, kind: "Coding exercise" })
                  }
                >
                  <Code2 />
                  Coding exercise
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    open("lesson", { module: dest, kind: "Article" })
                  }
                >
                  <Link2 />
                  External resource
                </Button>
              </>
            )}
          </div>
        )}
      </div>
      {moveDelMod && (
        <Modal
          title="Move lessons & delete module"
          close={() => !moveDelBusy && setMoveDelMod(null)}
          lockClose={moveDelBusy}
        >
          <div className="stack">
            <p className="text-sm">
              Move all <strong>{moveDelMod.lessons.length}</strong> lesson
              {moveDelMod.lessons.length === 1 ? "" : "s"} from{" "}
              <strong>“{moveDelMod.title}”</strong> into another module before
              deleting it. Lesson progress, bookmarks, and notes are preserved.
            </p>
            <label>
              Destination module
              <select
                value={moveDelTarget}
                onChange={(e) => setMoveDelTarget(e.target.value)}
                disabled={moveDelBusy}
              >
                {modules
                  .filter((x) => x.id !== moveDelMod.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.title} ({pluralize(x.lessons.length, "lesson")})
                    </option>
                  ))}
              </select>
            </label>
            <div className="row justify-end !gap-2">
              <Button
                variant="ghost"
                disabled={moveDelBusy}
                onClick={() => setMoveDelMod(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={moveDelBusy || !moveDelTarget}
                onClick={async () => {
                  setMoveDelBusy(true);
                  try {
                    const res = await deleteModuleCascade(
                      c.id,
                      moveDelMod.id,
                      moveDelTarget,
                    );
                    await qc.invalidateQueries();
                    toast.success(
                      `Moved ${res.moved_lessons} lesson(s) and deleted “${moveDelMod.title}”`,
                    );
                    setMoveDelMod(null);
                  } catch (e) {
                    toast.error(
                      e instanceof Error
                        ? e.message
                        : "Could not move lessons.",
                    );
                  } finally {
                    setMoveDelBusy(false);
                  }
                }}
              >
                {moveDelBusy ? "Moving…" : "Move lessons & delete module"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
