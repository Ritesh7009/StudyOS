import { capacityError, type Allocation } from "../../lib/plan";
import { countsTowardStudy, taskKinds } from "../../lib/workload";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Routines from "./Routines";
import { Link } from "react-router-dom";
import {
  Pencil,
  Trash2,
  Plus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Circle,
  CalendarX2,
  ListVideo,
  Play,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Checkbox } from "../../components/ui/primitives";
import { Icon, Modal, values } from "../../components/ui/common";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import ActionMenu from "../../components/ui/ActionMenu";
import { confirmDialog } from "../../stores/confirm";
import { open } from "../../stores/dialog";
import { onTabKeyDown } from "../../lib/tabs";
import { save, useData, remove } from "../../services/api";
import { download } from "../../services/api";
import type { Full, Item, Path, PlannedItem, PlannerPreview, Summary } from "../../types";
import { instant, isRoutineOccurrence, buildStudyCalendar, compareTasks, deviceZone, formatClock, parseClock, timeLabel, validateTiming, type Timing } from "../../lib/studySchedule";
import { formatDurationMinutes, pluralize } from "../../lib/format";
import { calendarDates, formatCalendarDate } from "../../lib/date";
import { SPRING_SNAPPY } from "../../components/ui/Motion";

const PLANNER_TABS = ["Today", "Week", "Month", "Upcoming", "Backlog"] as const;
type PlannerTab = (typeof PLANNER_TABS)[number];

export type Task = Item & Timing & {
  lesson_id: string | null;
  generated?: boolean;
  allocations?: Allocation[];
  course_id?: string | null;
  done: boolean;
  minutes: number;
  kind: string;
};

import type { Prefs } from "../../lib/preferences";
export type { Prefs } from "../../lib/preferences";

export function day(d = new Date(), timeZone?: string | null) {
  return formatCalendarDate(d, timeZone);
}

export function dates(n: number, start = new Date(), timeZone?: string | null) {
  return calendarDates(n, start, timeZone);
}

function TaskCompletion({task}: {task: Task}) {
  const [pending, setPending] = useState<boolean>();
  return <Checkbox aria-label={"Complete " + task.title}
    disabled={pending !== undefined} checked={pending ?? task.done}
    onCheckedChange={async () => {
      setPending(!task.done);
      try { await save("tasks/" + task.id, {done: !task.done}, "PATCH"); }
      finally { setPending(undefined); }
    }} />;
}

export function Tasks({
  items,
  edit,
  compact = false,
}: {
  items: Task[];
  edit?: (t: Task) => void;
  compact?: boolean;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  return (
    <div className="task-list">
      {!items.length ? (
        <p className="text-sm muted">No tasks scheduled.</p>
      ) : (
        [...items].sort(compareTasks).map((t) => {
          const expanded = !compact && Boolean(edit) && expandedId === t.id;
          return (
            <motion.div
              layout="position"
              className={"task-row-wrap" + (expanded ? " is-expanded" : "") + (t.done ? " is-done" : "")}
              key={t.id}
              transition={{ duration: 0.18 }}
            >
              <div className="line row task-row-main">
                <TaskCompletion task={t} />
                <div className="grow min-w-0">
                  <div className={(compact ? "break-words " : "truncate ") + "text-sm task-row-title " + (t.done ? "line-through" : "")}>
                    {t.course_id ? (
                      <Link
                        to={"/courses/" + t.course_id + (t.lesson_id ? "/learn/" + t.lesson_id : "/learn/current")}
                      >
                        {t.title}
                      </Link>
                    ) : edit && !compact ? (
                      <button
                        type="button"
                        className="task-row-expand-btn text-left truncate w-full"
                        onClick={() => setExpandedId(expanded ? null : t.id)}
                      >
                        {t.title}
                      </button>
                    ) : (
                      t.title
                    )}
                  </div>
                  <small className="tabular task-row-meta">
                    {t.kind} · {formatDurationMinutes(t.minutes)}
                    {!compact && (t.date ? " · " + t.date : " · Backlog")}
                    {timeLabel(t) ? " · " + timeLabel(t) : ""}
                  </small>
                  {t.allocations?.map(a => <Link key={a.lessonId} className="allocation-link" to={`/courses/${t.course_id}/learn/${a.lessonId}`}>
                    {a.title} · {a.minutes} min
                  </Link>)}
                  {!!t.allocations?.length && <small>{t.minutes - t.allocations.reduce((n,a)=>n+a.minutes,0)} min unallocated</small>}
                </div>
                {edit && (
                  <div className="row !gap-0.5 task-row-actions">
                    <Icon
                      title={expanded ? "Collapse details" : "Quick details"}
                      onClick={() => setExpandedId(expanded ? null : t.id)}
                    >
                      <ChevronDown className={"task-chevron" + (expanded ? " is-open" : "")} />
                    </Icon>
                    <Icon title="Edit task" onClick={() => edit(t)}>
                      <Pencil />
                    </Icon>
                    <ActionMenu
                      label={"Actions for task " + t.title}
                      items={[
                        {
                          label: "Edit task",
                          icon: <Pencil />,
                          onSelect: () => edit(t),
                        },
                        {
                          label: t.done ? "Mark incomplete" : "Mark complete",
                          icon: t.done ? <Circle /> : <CheckCircle2 />,
                          onSelect: () =>
                            save("tasks/" + t.id, { done: !t.done }, "PATCH"),
                        },
                        ...(t.date
                          ? [
                              {
                                label: "Move to backlog",
                                icon: <CalendarX2 />,
                                onSelect: () =>
                                  save("tasks/" + t.id, { date: null }, "PATCH"),
                              },
                            ]
                          : []),
                        {
                          label: "Delete task",
                          icon: <Trash2 />,
                          destructive: true,
                          separatorBefore: true,
                          onSelect: async () => {
                            await remove("tasks/" + t.id, t.title, {
                              title: "Delete task?",
                              description:
                                "Removes this study task from your planner. Your course lessons and completion progress are not affected.",
                              confirmLabel: "Delete task",
                            });
                          },
                        },
                      ]}
                    />
                  </div>
                )}
              </div>
              <AnimatePresence initial={false}>
                {expanded && edit && (
                  <motion.div
                    className="task-inline-sheet"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                  >
                    <div className="task-inline-inner">
                      <div className="row wrap !gap-2">
                        <label className="task-inline-field">
                          <span>Date</span>
                          <input
                            type="date"
                            value={t.date || ""}
                            onChange={(e) =>
                              void save("tasks/" + t.id, { date: e.target.value || null }, "PATCH")
                            }
                          />
                        </label>
                        <label className="task-inline-field">
                          <span>Minutes</span>
                          <input
                            type="number"
                            min={0}
                            max={1440}
                            defaultValue={t.minutes}
                            key={t.id + "-" + t.minutes}
                            onBlur={(e) => {
                              const next = Math.max(0, Math.min(1440, Number(e.target.value) || 0));
                              if (next !== t.minutes)
                                void save("tasks/" + t.id, { minutes: next }, "PATCH");
                            }}
                          />
                        </label>
                      </div>
                      <div className="row wrap !gap-2">
                        {t.course_id && (
                          <Button variant="secondary" asChild>
                            <Link
                              to={"/courses/" + t.course_id + (t.lesson_id ? "/learn/" + t.lesson_id : "/learn/current")}
                            >
                              <Play />
                              Open lesson
                            </Link>
                          </Button>
                        )}
                        <Button variant="secondary" onClick={() => edit(t)}>
                          <Pencil />
                          Full edit
                        </Button>
                        {t.date && (
                          <Button
                            variant="ghost"
                            onClick={() => void save("tasks/" + t.id, { date: null }, "PATCH")}
                          >
                            <CalendarX2 />
                            Backlog
                          </Button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          );
        })
      )}
    </div>
  );
}

function TaskLinks({ task }: { task: Task | null }) {
  const [course, setCourse] = useState(task?.course_id || "");
  const [lesson, setLesson] = useState(task?.lesson_id || "");
  const courses = useData<Summary[]>("courses?sort=name");
  const full = useData<Full>("courses/" + course, !!course);
  return <div className="pair">
    <label>Course
      <select name="course_id" value={course} onChange={e => { setCourse(e.target.value); setLesson(""); }}>
        <option value="">No course</option>
        {courses.data?.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        {course && !courses.data?.some(c => c.id === course) && <option value={course}>Existing course</option>}
      </select>
    </label>
    <label>Lesson
      <select name="lesson_id" value={lesson} onChange={e => setLesson(e.target.value)}>
        <option value="">Any lesson / study topic</option>
        {lesson && !full.data?.modules.some(m => m.lessons.some(l => l.id === lesson)) &&
          <option value={lesson}>Current lesson</option>}
        {full.data?.modules.map(m => <optgroup key={m.id} label={m.title}>
          {m.lessons.map(l => <option key={l.id} value={l.id}>{l.title}</option>)}
        </optgroup>)}
      </select>
    </label>
  </div>;
}

function Generate({ close }: { close: () => void }) {
  const paths = useData<Path[]>("paths"),
    courses = useData<Summary[]>("courses?sort=name");
  const [previewData, setPreview] = useState<PlannerPreview>();
  const [items, setItems] = useState<PlannedItem[]>([]);
  const [busy, wait] = useState(false);

  const [options, setOptions] = useState<Record<string,unknown>>({});
  const [accepted, accept] = useState(false);
  const [mode, setMode] = useState("free");
  const schedule = useData<Task[]>("tasks");
  const [sourceId, setSource] = useState("");
  const selectedSource = sourceId || (paths.data?.length ? "path_id/"+paths.data[0].id : "course_id/"+courses.data?.[0]?.id);
  const [sourceType, selectedId] = selectedSource.split("/");
  const ids = sourceType === "path_id" ? paths.data?.find(p=>p.id===selectedId)?.courses : [selectedId];
  const future = schedule.data?.filter(t => !t.done && t.course_id && ids?.includes(t.course_id) && t.date && t.date >= day()) || [];
  const matching = future.some(t => isRoutineOccurrence(t.id) && !t.lesson_id && countsTowardStudy(t.kind));
  const replacements = future.filter(t=>t.generated && t.date! > day());

  const error = previewData && capacityError(items,previewData.capacity);
  const total = items.reduce((n,i)=>n+i.minutes,0);
  const needsConsent = previewData && (previewData.unrealistic || previewData.replaceIds.length > 0);
  const defaultEnd = day(new Date(Date.now() + 28 * 86400000));

  return (
    <Modal title="Generate study plan" close={close} wide lockClose={busy}
      dirty={previewData ? JSON.stringify(items) !== JSON.stringify(previewData.items) : undefined}>
      {!previewData ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const source = String(f.get("source") || "");
            const [k, id] = source.split("/");
            wait(true);
            const input = {
              [k]: id, mode,
              ...(mode === "replace" ? { replace_ids:f.getAll("replace_ids") } : {}), start: String(f.get("start")), end: String(f.get("end")),
              fallback: Number(f.get("fallback") || 20),
              include_optional: f.has("include_optional"),
              include_revision: f.has("include_revision"),
              respect_prerequisites: f.has("respect_prerequisites"),
            };
            setOptions(input);
            accept(false);
            const res = await save<PlannerPreview>("planner/preview", input, "POST", false);
            wait(false);
            if (res) {
              setPreview(res);
              setItems(res.items);
            }
          }}
        >
          {!(paths.data?.length || courses.data?.length) ? (
            <div className="card stack">
              <p className="text-sm">
                Create a course or import a YouTube playlist first to generate a study plan.
              </p>
              <div className="row wrap">
                <Button
                  type="button"
                  onClick={() => {
                    close();
                    open("course");
                  }}
                >
                  <Plus />
                  Create course
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    close();
                    open("playlist");
                  }}
                >
                  <ListVideo />
                  Import playlist
                </Button>
              </div>
            </div>
          ) : (
          <label>
            Course or learning path
            <select required name="source" value={selectedSource} onChange={e=>setSource(e.target.value)}>
              {paths.data?.map((p) => (
                <option value={"path_id/" + p.id} key={p.id}>
                  Path · {p.title}
                </option>
              ))}
              {courses.data?.map((c) => (
                <option value={"course_id/" + c.id} key={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          )}
          <label>Scheduling mode
            <select value={mode} onChange={e=>setMode(e.target.value)}>
              <option value="fill">Fill existing study blocks</option>
              <option value="free">Use remaining free capacity</option>
              <option value="replace">Replace future generated lessons in this range</option>
            </select>
          </label>
          {matching && mode !== "fill" && <Button type="button" variant="secondary" onClick={()=>setMode("fill")}>Recommended · Fill matching routines</Button>}
          {mode === "replace" && <fieldset className="card stack">
            <legend>Choose future tasks to replace</legend>
            <small>Only checked tasks inside the date range can be removed. All other tasks stay scheduled.</small>
            {!replacements.length && <p>No future generated lessons for this selection.</p>}
            {replacements.map(t=><label key={t.id} className="row">
              <input type="checkbox" name="replace_ids" value={t.id} defaultChecked={Array.isArray(options.replace_ids) && options.replace_ids.includes(t.id)} />
              {t.date} · {t.title} · {t.minutes} min
            </label>)}
          </fieldset>}
          <label className="row"><input type="checkbox" name="include_optional" defaultChecked={!!options.include_optional} />Include optional lessons</label>
          <div className="pair">
            <label>
              Start date
              <input name="start" type="date" min={day()} required defaultValue={String(options.start || day())} />
            </label>
            <label>
              Target end date
              <input name="end" type="date" required defaultValue={String(options.end || defaultEnd)} />
            </label>
          </div>
          <label>
            Fallback minutes for lessons without duration
            <input
              type="number"
              min="1"
              max="480"
              required
              name="fallback"
              defaultValue={Number(options.fallback || 20)}
            />
          </label>
          <label className="row text-sm">
            <input type="checkbox" name="respect_prerequisites" defaultChecked={options.respect_prerequisites !== false} />
            Follow the recommended course order
          </label>
          <label className="row text-sm">
            <input type="checkbox" name="include_revision" defaultChecked={!!options.include_revision} disabled={mode === "fill"} />
            Include a daily revision block when flashcards are due
          </label>
          <small>
            Uses your daily study limit and active weekdays from Settings. Long
            lessons are split into manageable chunks, completed lessons are
            skipped, and open scheduled lessons are deduplicated.
          </small>
          <Button disabled={busy || !(paths.data?.length || courses.data?.length)}>
            {busy ? "Computing…" : "Preview schedule"}
          </Button>
        </form>
      ) : (
        <div className="stack">
          {previewData.unrealistic && (
            <div className="card row" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <div className="text-sm tabular">
                {previewData.required_minutes} min requested · {previewData.available_minutes} min available.
                Extend the date range or adjust your study schedule.
              </div>
            </div>
          )}
          {previewData.warnings.map((w, i) => (
            <small key={i} className="block">
              • {w}
            </small>
          ))}
          <small className="tabular">
            {total} min · {items.length} proposed blocks · Skipped {previewData.skipped_completed} completed &{" "}
            {previewData.skipped_scheduled} already scheduled
          </small>

          {!items.length && !previewData.unrealistic && (
            <p className="text-sm">No remaining lessons need scheduling.</p>
          )}

          {previewData.replaceIds.length > 0 && <div className="card stack">
            <strong>To be removed on save</strong>
            {replacements.filter(t=>previewData.replaceIds.includes(t.id)).map(t=><small key={t.id}>{t.date} · {t.title} · {t.minutes} min</small>)}
          </div>}
          {error && <p role="alert">{error}</p>}
          {needsConsent && !!items.length && <label className="row">
            <input type="checkbox" checked={accepted} onChange={e=>accept(e.target.checked)} />
            Save only the shown blocks{previewData.replaceIds.length ? ` and remove ${previewData.replaceIds.length} future generated tasks for this selection` : " and leave overflow unscheduled"}
          </label>}
          <div className="max-h-72 overflow-y-auto" onChange={()=>accept(false)}>
            {items.map((t, i) => (
              <div className="stack line" key={i}>
                <div className="row wrap">
                  <strong className="text-sm grow">{t.title}</strong>
                  <small>{t.kind}</small>
                </div>
                {t.reason && <small>{t.reason}</small>}
                <div className="row">
                  <input
                    aria-label="Date"
                    disabled={!!t.blockId}
                    type="date"
                    value={t.date || ""}
                    onChange={(e) =>
                      setItems(
                        items.map((x, j) =>
                          i === j ? { ...x, date: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  <input
                    aria-label="Minutes"
                    type="number"
                    min="1"
                    value={t.minutes}
                    onChange={(e) =>
                      setItems(
                        items.map((x, j) =>
                          i === j
                            ? { ...x, minutes: Number(e.target.value) }
                            : x,
                        ),
                      )
                    }
                  />
                  <Icon
                    title="Exclude"
                    onClick={() => { accept(false); setItems(items.filter((_, j) => j !== i)); }}
                  >
                    <Trash2 />
                  </Icon>
                </div>
              </div>
            ))}
          </div>

          <div className="row wrap">
            <Button variant="secondary" onClick={() => setPreview(undefined)}>
              Back
            </Button>
            <Button
              disabled={!items.length || busy || !!error || (!!needsConsent && !accepted)}
              onClick={async () => {
                wait(true);
                if (await save("planner/apply", {items,options,fingerprint:previewData.fingerprint})) {
                  toast.success(`Scheduled ${items.length} study blocks`);
                  close();
                }
                wait(false);
              }}
            >
              Save schedule
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Planner() {
  const [clock, tick] = useState(Date.now);
  const [taskSaving, waitForTask] = useState(false);
  const [estimate, estimateTask] = useState<{date:string; kind:string; minutes:number}>();
  useEffect(()=>{
    const timer = window.setInterval(()=>tick(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  const [tab, view] = useState<PlannerTab>("Today"),
    [edit, set] = useState<Task | null>(),
    [newTaskDate, setNewTaskDate] = useState<string | null>(null),
    [generate, plan] = useState(false),
    [routineModal, setRoutineModal] = useState(false),
    [offset, shift] = useState(0),
    [dragId, setDragId] = useState<string | null>(null),
    [dragDay, setDragDay] = useState<string | null>(null);
  const { data, error } = useData<Task[]>("tasks"),
    today = day(),
    prefs = useData<Prefs>("preferences");

  const candidate = estimate ?? {date:edit ? edit.date : newTaskDate || today, minutes:edit?.minutes ?? 25,kind:edit?.kind || "Study"};
  const planned = data?.reduce((n,t)=>n+(t.id!==edit?.id && t.date===candidate.date && countsTowardStudy(t.kind) ? t.minutes : 0),0);
  const start = new Date(today+"T12:00:00Z");
  const month = tab === "Month";
  if (month) start.setUTCMonth(start.getUTCMonth()+offset,1);
  else start.setUTCDate(start.getUTCDate()-start.getUTCDay()+offset*7);
  const range = calendarDates(
    month ? new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate() : 7,
    start.toISOString().slice(0,10),
  );
  const items =
    data
      ?.filter((t) =>
        tab === "Today"
          ? t.date === today
          : tab === "Upcoming"
            ? t.date && t.date > today
            : tab === "Backlog"
              ? (!t.date || t.date < today) && !t.done
              : t.date && range.includes(t.date),
      )
      .sort(compareTasks) || [];
  const overdueCount =
    data?.filter((t) => t.date && t.date < today && !t.done && t.startMinute == null).length || 0;

  const prefsReady = prefs.data !== undefined;
  const prefsError = Boolean(prefs.error && !prefsReady);
  const dailyTarget: number | null = prefsReady
    ? Math.max(1, Number(prefs.data?.daily) || 60)
    : null;

  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <h1>Study Planner</h1>
          <p className="tabular text-sm min-h-[1.4em]">
            Daily target ·{" "}
            {dailyTarget !== null ? (
              <>{formatDurationMinutes(dailyTarget)}</>
            ) : prefsError ? (
              <button
                type="button"
                className="link"
                disabled={prefs.isFetching}
                onClick={() => void prefs.refetch()}
              >
                {prefs.isFetching ? "Retrying…" : "Couldn't load target (retry)"}
              </button>
            ) : (
              <span className="muted" role="status">Loading…</span>
            )}{" "}
            ·{" "}
            <Link className="link" to="/settings">
              Edit preferences
            </Link>
          </p>
        </div>
        {overdueCount > 0 && (
          <Button
            variant="secondary"
            onClick={async () => {
              const res = await save<{ moved: number }>(
                "planner/recover",
                { start: today },
                "POST",
              );
              if (res)
                toast.success(`Rescheduled ${pluralize(res.moved, "overdue task")}`);
            }}
          >
            <RotateCcw />
            Recover {overdueCount} untimed
          </Button>
        )}
        <ActionMenu
          label="More planner actions"
          items={[
            {
              label: "Export .ics calendar",
              icon: <Download />,
              disabled: !data?.some((t) => t.date && !t.done),
              onSelect: () => {
                try {
                  download(
                    "currio-schedule.ics",
                    buildStudyCalendar((data || []).filter((t) => !t.done)),
                  );
                } catch (e) {
                  toast.error((e as Error).message);
                }
              },
            },
            {
              label: "Clear generated tasks",
              icon: <Trash2 />,
              destructive: true,
              separatorBefore: true,
              disabled: !data?.some((t) => !t.done && t.generated),
              onSelect: async () => {
                await confirmDialog({
                  title: "Clear generated schedule?",
                  description:
                    "Removes incomplete tasks generated by the study planner. Manual, older, and completed tasks are kept.",
                  confirmLabel: "Clear generated tasks",
                  destructive: true,
                  onConfirm: async () => {
                    const res = await save<{ deleted: number }>(
                      "planner/clear",
                      {},
                    );
                    if (res)
                      toast.success(`Cleared ${pluralize(res.deleted, "generated task")}`);
                  },
                });
              },
            },
          ]}
        />
        <Button variant="secondary" onClick={() => setRoutineModal(true)}>Study routines</Button>
        <Button variant="secondary" onClick={() => plan(true)}>
          Generate study plan
        </Button>
        <Button onClick={() => set(null)}>
          <Plus />
          New task
        </Button>
      </div>

      <div
        className="currio-seg"
        role="tablist"
        aria-label="Planner views"
        onKeyDown={(e) =>
          onTabKeyDown(e, PLANNER_TABS, tab, (next) => {
            view(next);
            shift(0);
          })
        }
      >
        {PLANNER_TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            className="currio-seg-btn"
            aria-selected={tab === t}
            tabIndex={tab === t ? 0 : -1}
            onClick={() => {
              view(t);
              shift(0);
            }}
          >
            {tab === t && (
              <motion.span
                layoutId="planner-tab-indicator"
                className="currio-seg-thumb"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="currio-seg-label">{t}</span>
          </button>
        ))}
      </div>

      {tab === "Today" && data && (() => {
        const scheduled = data.filter(t => t.date === today);
        const active = scheduled.find(t=>{
          if (t.done || !t.date || t.startMinute == null || !t.timeZone) return false;
          try {
            const start = instant(t.date,t.startMinute,t.timeZone);
            return start <= clock && clock < start + t.minutes*60000;
          } catch { return false; }
        });
        const todayTasks = scheduled.filter(t => countsTowardStudy(t.kind));
        const otherMin = scheduled.filter(t => !countsTowardStudy(t.kind)).reduce((n,t) => n + t.minutes, 0);
        const plannedMin = todayTasks.reduce((s, t) => s + (t.minutes || 0), 0);
        const doneMin = todayTasks
          .filter((t) => t.done)
          .reduce((s, t) => s + (t.minutes || 0), 0);
        const remainingTaskMin = Math.max(0, plannedMin - doneMin);
        const cap = dailyTarget;
        const availableMin = cap !== null ? Math.max(0, cap - plannedMin) : null;
        const overCap = cap !== null && plannedMin > cap;
        return (
          <section className="card stack" aria-label="Today's capacity">
            <div className="row wrap">
              <strong className="text-sm grow">Today&apos;s capacity</strong>
              {cap !== null ? (
                <small className={"tabular" + (overCap ? " amber" : "")}>
                  {formatDurationMinutes(plannedMin)} of {formatDurationMinutes(cap)} scheduled
                  {overCap ? ` · ${formatDurationMinutes(plannedMin - cap)} over target` : ""}
                </small>
              ) : prefsError ? (
                <small className="muted">Target unavailable · {formatDurationMinutes(plannedMin)} scheduled</small>
              ) : (
                <small className="muted" role="status">Loading your daily target…</small>
              )}
            </div>
            {cap !== null ? (
              <progress
                value={Math.min(plannedMin, cap)}
                max={cap}
                aria-label="Daily study capacity"
              />
            ) : (
              <div className="skeleton !h-2 !rounded-full" aria-hidden="true" />
            )}
            {active && <div className="card row wrap">
              <strong>Now · {timeLabel(active)}</strong>
              <button className="link grow text-left break-words" onClick={()=>set(active)}>{active.title}</button>
            </div>}
            {otherMin > 0 && <small>Outside study target · {formatDurationMinutes(otherMin)} for career and personal tasks</small>}
            <div className="capacity-metrics">
              <div>
                <small>Scheduled</small>
                <strong className="tabular">{formatDurationMinutes(plannedMin)}</strong>
              </div>
              <div>
                <small>Completed</small>
                <strong className="tabular">{formatDurationMinutes(doneMin)}</strong>
              </div>
              <div>
                <small>Remaining</small>
                <strong className="tabular">{formatDurationMinutes(remainingTaskMin)}</strong>
              </div>
              <div>
                <small>{overCap ? "Over target" : "Available"}</small>
                <strong className={"tabular" + (overCap ? " amber" : "")}>
                  {cap === null
                    ? "—"
                    : overCap
                      ? `+${formatDurationMinutes(plannedMin - cap)}`
                      : formatDurationMinutes(availableMin)}
                </strong>
              </div>
            </div>
          </section>
        );
      })()}

      {(tab === "Week" || month) && (
        <>
          <div className="row">
            <Icon title="Earlier" onClick={() => shift(offset - 1)}>
              <ChevronLeft />
            </Icon>
            <span className="tabular text-sm">
              {range[0]} – {range.at(-1)}
            </span>
            <Icon title="Later" onClick={() => shift(offset + 1)}>
              <ChevronRight />
            </Icon>
            <small className="ml-2">Drag tasks between days to reschedule</small>
          </div>
          <div className="calendar">
            {range.map((d, i) => {
              const dayTasks = items.filter((t) => t.date === d);
              const dayMins = dayTasks.filter(t => countsTowardStudy(t.kind)).reduce((sum, t) => sum + (t.minutes || 0), 0);
              const dayCap = dailyTarget;
              const isOver = dayCap !== null && dayMins > dayCap;
              const fillPct =
                dayCap !== null
                  ? Math.min(100, Math.round((dayMins / Math.max(1, dayCap)) * 100))
                  : 0;
              return (
              <div
                key={d}
                className={[
                  d === today ? "is-today" : "",
                  dragDay === d ? "drag-over" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{
                  gridColumnStart: i === 0 ? start.getUTCDay() + 1 : undefined,
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragDay(d);
                }}
                onDragLeave={() => setDragDay(null)}
                onDrop={async (e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData("text/plain") || dragId;
                  setDragDay(null);
                  setDragId(null);
                  if (!id) return;
                  await save("tasks/" + id, { date: d }, "PATCH");
                }}
              >
                <div className="row !gap-1 justify-between cal-day-head">
                  <small>
                    {new Date(d + "T12:00").toLocaleDateString(undefined, {
                      weekday: "short",
                    })}{" "}
                    <strong className="tabular">{Number(d.slice(-2))}</strong>
                  </small>
                  <div className="row !gap-1">
                    {dayMins > 0 && (
                      <small className={"tabular text-[10px]" + (isOver ? " amber" : "")}>
                        {formatDurationMinutes(dayMins)}
                      </small>
                    )}
                    <button
                      type="button"
                      className="cal-day-add"
                      aria-label={`Add task for ${d}`}
                      title={`Add task for ${d}`}
                      onClick={() => {
                        setNewTaskDate(d);
                        set(null);
                      }}
                    >
                      <Plus aria-hidden="true" />
                    </button>
                  </div>
                </div>
                {dayMins > 0 && dayCap !== null && (
                  <div className="cal-cap-track" aria-hidden="true">
                    <div
                      className={"cal-cap-fill" + (isOver ? " is-over" : "")}
                      style={{ width: `${fillPct}%` }}
                    />
                  </div>
                )}
                <div className="mt-1 stack">
                  {dayTasks.map((t) => (
                      <button
                        key={t.id}
                        draggable
                        onDragStart={(e) => {
                          setDragId(t.id);
                          e.dataTransfer.setData("text/plain", t.id);
                        }}
                        title={t.title+" · "+formatDurationMinutes(t.minutes)}
                        style={month ? undefined : {minHeight:Math.min(130,Math.max(40,t.minutes))}}
                        className="calendar-task link block text-left text-xs"
                        onDragEnd={()=>{setDragId(null);setDragDay(null);}}
                        onClick={() => set(t)}
                      >
                        {t.done ? "✓ " : ""}{t.startMinute != null ? formatClock(t.startMinute) + " " : ""}
                        {t.title}
                        <small className="block">{formatDurationMinutes(t.minutes)}</small>
                      </button>
                    ))}
                </div>
              </div>
              );
            })}
          </div>
        </>
      )}

      {data ? <Tasks items={items} edit={set} /> : <ListPageSkeleton kind="planner" section error={error} />}
      {generate && <Generate close={() => plan(false)} />}
      {routineModal && <Routines close={() => setRoutineModal(false)} />}

      {edit !== undefined && (
        <Modal
          title={edit ? "Edit task" : "New task"}
          lockClose={taskSaving}
          close={() => {
            estimateTask(undefined);
            setNewTaskDate(null);
            set(undefined);
          }}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (taskSaving) return;
              const d = values(e.currentTarget);
              waitForTask(true);
              try {
                const timing = validateTiming({
                  date: d.date || null,
                  minutes: Number(d.minutes || 0),
                  startMinute: d.start_time ? parseClock(d.start_time) : null,
                  timeZone: d.timeZone || null,
                  reminderMinutes: d.reminderMinutes ? Number(d.reminderMinutes) : null,
                });
                if (await save(
                  edit ? "tasks/" + edit.id : "tasks",
                  { ...d, ...timing, lesson_id: d.lesson_id || null, course_id: d.course_id || null },
                  edit ? "PATCH" : "POST",
                )) {
                  estimateTask(undefined);
                  setNewTaskDate(null);
                  set(undefined);
                }
              } catch (e) {
                toast.error((e as Error).message);
              } finally {
                waitForTask(false);
              }
            }}
            onChange={e=>{
              const f = new FormData(e.currentTarget);
              estimateTask({date:String(f.get("date")),kind:String(f.get("kind")),minutes:Number(f.get("minutes"))});
            }}
          >
            <label>
              Task title
              <input name="title" required defaultValue={edit?.title} />
            </label>
            <label>
              Type
              <select name="kind" defaultValue={edit?.kind || "Study"}>
                {taskKinds.map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <small>Career and Personal tasks stay on your calendar without counting toward study time.</small>
            <TaskLinks task={edit} />
            <label>
              Date (blank for backlog)
              <input
                type="date"
                name="date"
                defaultValue={edit ? edit.date || "" : newTaskDate || today}
              />
            </label>
            <div className="pair">
              <label>Start time (optional)
                <input name="start_time" type="time" defaultValue={edit?.startMinute != null ? formatClock(edit.startMinute) : ""} />
              </label>
              <label>Time zone
                <input name="timeZone" maxLength={64} defaultValue={edit?.timeZone || prefs.data?.timezone || deviceZone()} placeholder="Asia/Kolkata" />
              </label>
            </div>
            <label>Calendar reminder
              <select name="reminderMinutes" defaultValue={edit?.reminderMinutes ?? ""}>
                <option value="">None</option>
                <option value="0">At start</option>
                <option value="5">5 minutes before</option>
                <option value="10">10 minutes before</option>
                <option value="15">15 minutes before</option>
                <option value="30">30 minutes before</option>
              </select>
            </label>
            <small>Timed tasks keep their selected timezone. Export .ics and import into your calendar to enable calendar alerts; this is not background push.</small>
            <label>
              Planned minutes
              <input
                name="minutes"
                type="number"
                min="0"
                max="1440"
                required
                defaultValue={edit?.minutes ?? 25}
              />
            </label>
            {candidate.date && countsTowardStudy(candidate.kind) && prefs.data && planned != null && (
              <small role="status" className="tabular">
                {planned + candidate.minutes} of {prefs.data.daily} min planned
                {planned + candidate.minutes > prefs.data.daily && <> · {planned+candidate.minutes-prefs.data.daily} min over your goal</>}
                {!prefs.data.days.includes(new Date(candidate.date+"T12:00Z").getUTCDay()) && " · Outside your study days"}
              </small>
            )}
            <Button disabled={taskSaving}>{taskSaving ? "Saving…" : "Save task"}</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
