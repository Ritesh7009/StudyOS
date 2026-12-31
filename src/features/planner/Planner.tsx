import { capacityError, classifyOverdueTasks, distributeMissedTasks, type Allocation, type OverdueUnscheduledReason } from "../../lib/plan";
import { countsTowardStudy, taskKinds } from "../../lib/workload";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import Routines from "./Routines";
import { Link, useSearchParams } from "react-router-dom";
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
import type { Full, Item, Path, PlannedItem, PlannerPreview, SequenceMode, Summary } from "../../types";
import { instant, isRoutineOccurrence, buildStudyCalendar, compareTasks, deviceZone, formatClock, parseClock, timeLabel, validateTiming, type Timing } from "../../lib/studySchedule";
import { formatDurationMinutes, pluralize } from "../../lib/format";
import { calendarDates, formatCalendarDate } from "../../lib/date";
import { SPRING_SNAPPY } from "../../components/ui/Motion";

const PLANNER_TABS = ["Today", "Week", "Month", "Upcoming", "Backlog"] as const;
type PlannerTab = (typeof PLANNER_TABS)[number];

export type Task = Item & Timing & {
  cancelled?: boolean;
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
  const sourcesReady = Boolean(paths.data && courses.data && schedule.data);
  const [sourceId, setSource] = useState("");
  useEffect(() => {
    if (!sourcesReady || sourceId) return;
    if (paths.data?.length) setSource("path_id/" + paths.data[0].id);
    else if (courses.data?.length) setSource("course_id/" + courses.data[0].id);
  }, [sourcesReady, sourceId, paths.data, courses.data]);
  const fallbackSource = paths.data?.length
    ? "path_id/" + paths.data[0].id
    : courses.data?.[0]?.id
      ? "course_id/" + courses.data[0].id
      : "";
  const selectedSource = sourceId || fallbackSource;
  const [sourceType, selectedId] = selectedSource ? selectedSource.split("/") : ["", ""];
  const selectedPath = sourceType === "path_id" ? paths.data?.find(p=>p.id===selectedId) : undefined;
  const ids = selectedPath ? selectedPath.courses : selectedId ? [selectedId] : [];
  const hasExplicitPrereqs = Boolean(
    selectedPath?.entries?.some((e) => Array.isArray(e.prerequisites) && e.prerequisites.length > 0),
  );
  const future = schedule.data?.filter(t => !t.done && t.course_id && ids?.includes(t.course_id) && t.date && t.date >= day()) || [];
  const matchingCourseIds = new Set(
    future.filter(t => isRoutineOccurrence(t.id) && !t.lesson_id && countsTowardStudy(t.kind)).map(t => t.course_id!),
  );
  const matching = matchingCourseIds.size > 0;
  const hasMultipleMatchingRoutines = sourceType === "path_id" && matchingCourseIds.size > 1;
  const recommendedSequence: SequenceMode = hasMultipleMatchingRoutines
    ? hasExplicitPrereqs
      ? "prerequisites"
      : "parallel"
    : "strict";
  const [sequenceMode, setSequenceMode] = useState<SequenceMode>(recommendedSequence);
  useEffect(() => {
    setSequenceMode((prev) => {
      if (options.sequence_mode) return prev;
      return recommendedSequence;
    });
  }, [recommendedSequence, options.sequence_mode]);
  const replacements = future.filter(t=>t.generated && t.date! > day());

  const error = previewData && capacityError(items,previewData.capacity);
  const revisionMinutes = previewData?.revision_minutes ?? items.filter((it) => it.kind === "Revision").reduce((n, i) => n + i.minutes, 0);
  const availableLessonMinutes = previewData?.available_lesson_minutes ?? Math.max(0, (previewData?.available_minutes ?? 0) - revisionMinutes);
  const allocatedLessons = previewData?.allocated_minutes ?? items.filter((it) => it.kind !== "Revision").reduce((n, i) => n + i.minutes, 0);
  const unallocatedMinutes = previewData ? Math.max(0, previewData.required_minutes - allocatedLessons) : 0;
  const unusedCapacity = previewData?.unused_capacity_minutes ?? (previewData ? Math.max(0, availableLessonMinutes - allocatedLessons) : 0);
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
              sequence_mode: sequenceMode,
              respect_prerequisites: sequenceMode !== "parallel",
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
          {sourceType === "path_id" && (
            <fieldset className="card stack !gap-2">
              <legend className="text-sm font-medium">Course sequencing</legend>
              {([
                [
                  "parallel",
                  "Parallel courses",
                  "Let independent courses fill their matching study blocks at the same time while keeping lessons ordered within each course.",
                ],
                [
                  "prerequisites",
                  "Respect explicit prerequisites",
                  "Wait only for declared prerequisites in this path. Independent courses can still progress in parallel.",
                ],
                [
                  "strict",
                  "Follow the recommended course order",
                  "Finish scheduling each course before moving on to lessons from the next course.",
                ],
              ] as const).map(([val, label, desc]) => (
                <label key={val} className="row items-start !gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="sequence_mode"
                    value={val}
                    checked={sequenceMode === val}
                    onChange={() => setSequenceMode(val)}
                    className="mt-1"
                  />
                  <span className="stack !gap-0.5">
                    <span className="font-medium">
                      {label}
                      {hasMultipleMatchingRoutines && val === recommendedSequence ? " (Recommended)" : ""}
                    </span>
                    <small className="muted">{desc}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="row text-sm">
            <input type="checkbox" name="include_revision" defaultChecked={!!options.include_revision} disabled={mode === "fill"} />
            Include a daily revision block when flashcards are due
          </label>
          <small>
            Uses your daily study limit and active weekdays from Settings. Long
            lessons are split into manageable chunks, completed lessons are
            skipped, and open scheduled lessons are deduplicated.
          </small>
          <Button disabled={busy || !sourcesReady || !selectedSource}>
            {busy ? "Computing…" : !sourcesReady ? "Loading courses…" : "Preview schedule"}
          </Button>
        </form>
      ) : (
        <div className="stack">
          {previewData.unrealistic && (
            <div className="card row" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <div className="text-sm tabular">
                {formatDurationMinutes(previewData.required_minutes)} required ·{" "}
                {formatDurationMinutes(previewData.available_minutes)} available ·{" "}
                {formatDurationMinutes(allocatedLessons)} allocated ·{" "}
                {formatDurationMinutes(unallocatedMinutes)} unallocated.
                Extend the date range or adjust your study schedule.
              </div>
            </div>
          )}
          {previewData.warnings.map((w, i) => (
            <small key={i} className="block">
              • {w}
            </small>
          ))}
          <div className="card stack !gap-1 text-xs tabular">
            <div className="row wrap !gap-x-4 !gap-y-1">
              <span><strong>{formatDurationMinutes(previewData.required_minutes)}</strong> required</span>
              <span><strong>{formatDurationMinutes(previewData.available_minutes)}</strong> available</span>
              {revisionMinutes > 0 && (
                <span><strong>{formatDurationMinutes(revisionMinutes)}</strong> revision</span>
              )}
              {revisionMinutes > 0 && (
                <span><strong>{formatDurationMinutes(availableLessonMinutes)}</strong> for lessons</span>
              )}
              <span><strong>{formatDurationMinutes(allocatedLessons)}</strong> allocated</span>
              {unallocatedMinutes > 0 && (
                <span><strong>{formatDurationMinutes(unallocatedMinutes)}</strong> unallocated</span>
              )}
              {unusedCapacity > 0 && (
                <span><strong>{formatDurationMinutes(unusedCapacity)}</strong> unused capacity</span>
              )}
            </div>
            <small>
              {items.length} proposed blocks · Skipped {previewData.skipped_completed} completed &amp;{" "}
              {previewData.skipped_scheduled} already scheduled
              {previewData.skipped_optional ? ` · Excluded ${previewData.skipped_optional} optional` : ""}
            </small>
            {unusedCapacity > 0 && previewData.unused_reason && (
              <small className="muted">{previewData.unused_reason}</small>
            )}
          </div>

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

function overdueReasonLabel(reason: OverdueUnscheduledReason, dailyLimit?: number): string {
  if (reason === "invalid_preferences") return "Study schedule preferences are unavailable.";
  if (reason === "no_active_weekdays") return "No active study weekdays are configured in Settings.";
  if (reason === "oversized_for_daily_limit") {
    return dailyLimit
      ? `Exceeds daily limit (${formatDurationMinutes(dailyLimit)}). Choose a single target date instead.`
      : "Exceeds daily limit. Choose a single target date instead.";
  }
  return "No open slot found within the next 365 days.";
}

function RecoverOverdueModal({
  overdue,
  allTasks,
  today,
  prefs,
  prefsError,
  onRetryPrefs,
  close,
}: {
  overdue: Task[];
  allTasks: Task[];
  today: string;
  prefs?: Prefs;
  prefsError?: boolean;
  onRetryPrefs?: () => void;
  close: () => void;
}) {
  const [action, setAction] = useState<"distribute" | "reschedule" | "backlog">("distribute");
  const [targetDate, setTargetDate] = useState(today);
  const [selected, setSelected] = useState<string[]>(() => overdue.map((t) => t.id));
  const [busy, setBusy] = useState(false);
  const submittingRef = useRef(false);
  const [lastSummary, setLastSummary] = useState<string>("");

  const hasLoadedPrefs = Boolean(
    prefs && Array.isArray(prefs.days) && Number.isFinite(Number(prefs.daily)) && Number(prefs.daily) > 0,
  );
  const chosenTasks = overdue.filter((t) => selected.includes(t.id));
  const existingUsed: Record<string, number> = {};
  for (const t of allTasks) {
    if (t.date && countsTowardStudy(t.kind) && !selected.includes(t.id)) {
      existingUsed[t.date] = (existingUsed[t.date] || 0) + Number(t.minutes || 0);
    }
  }
  const distribution =
    action === "distribute"
      ? hasLoadedPrefs
        ? distributeMissedTasks(
            chosenTasks,
            targetDate,
            prefs!.days,
            prefs!.daily,
            existingUsed,
          )
        : {
            allocated: [],
            unscheduled: chosenTasks.map((task) => ({
              task,
              reason: "invalid_preferences" as OverdueUnscheduledReason,
            })),
          }
      : {
          allocated: chosenTasks.map((task) => ({
            task,
            date: action === "backlog" ? "" : targetDate,
          })),
          unscheduled: [] as Array<{ task: Task; reason: OverdueUnscheduledReason }>,
        };

  const allocatedById = new Map(distribution.allocated.map((r) => [r.task.id, r]));
  const unscheduledById = new Map(distribution.unscheduled.map((r) => [r.task.id, r]));
  const canApply = distribution.allocated.length > 0 && (action !== "distribute" || hasLoadedPrefs);

  return (
    <Modal title="Recover overdue study tasks" close={close} wide lockClose={busy}>
      <div className="stack">
        <p className="text-sm muted m-0">
          Review how your overdue untimed tasks will move before confirming. Nothing is deleted.
          {action === "reschedule" && " Study tasks that exceed the daily target or fall on an inactive day will stay overdue."}
        </p>
        {action === "distribute" && !hasLoadedPrefs && (
          <div className="card row wrap justify-between !gap-2" role="alert">
            <span className="text-sm">
              {prefsError
                ? "Could not load your study preferences. Retry or choose a single target date or backlog."
                : "Loading your daily limit and study weekdays…"}
            </span>
            {prefsError && onRetryPrefs && (
              <Button type="button" variant="secondary" onClick={onRetryPrefs}>
                Retry
              </Button>
            )}
          </div>
        )}
        <div className="pair">
          <label>
            Action
            <select
              value={action}
              onChange={(e) => {
                setLastSummary("");
                setAction(e.target.value as "distribute" | "reschedule" | "backlog");
              }}
            >
              <option value="distribute">Distribute across available future study slots</option>
              <option value="reschedule">Reschedule all to one date</option>
              <option value="backlog">Move to backlog (no date)</option>
            </select>
          </label>
          {action !== "backlog" && (
            <label>
              {action === "distribute" ? "Start date" : "Target date"}
              <input
                type="date"
                min={today}
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value || today)}
              />
            </label>
          )}
        </div>
        {action === "distribute" && distribution.unscheduled.length > 0 && hasLoadedPrefs && (
          <div className="card stack !gap-1 text-sm" role="status">
            <strong className="font-medium">
              {pluralize(distribution.unscheduled.length, "task")} cannot be auto-distributed
            </strong>
            <small className="muted">
              These tasks will stay untouched unless you switch to &ldquo;Reschedule all to one date&rdquo; or &ldquo;Move to backlog&rdquo;.
            </small>
          </div>
        )}
        {lastSummary && (
          <div className="card text-sm" role="status">
            {lastSummary}
          </div>
        )}
        <div className="max-h-64 overflow-y-auto stack !gap-1">
          {overdue.map((t) => {
            const checked = selected.includes(t.id);
            const row = allocatedById.get(t.id);
            const skipped = unscheduledById.get(t.id);
            return (
              <label key={t.id} className="line row wrap text-sm">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSelected((prev) =>
                      prev.includes(t.id) ? prev.filter((id) => id !== t.id) : [...prev, t.id],
                    )
                  }
                />
                <span className="grow min-w-0">
                  <span className="block truncate">{t.title}</span>
                  {checked && skipped && hasLoadedPrefs && (
                    <small className="block danger-text">
                      {overdueReasonLabel(skipped.reason, prefs?.daily)}
                    </small>
                  )}
                </span>
                <small className="tabular muted">
                  {formatDurationMinutes(t.minutes)} · {t.date}
                  {checked && row
                    ? action === "backlog"
                      ? " → Backlog"
                      : ` → ${row.date}`
                    : checked && skipped
                      ? " · Unscheduled"
                      : ""}
                </small>
              </label>
            );
          })}
        </div>
        <div className="row wrap justify-end !gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={busy || !canApply}
            onClick={async () => {
              if (submittingRef.current || busy || !canApply) return;
              submittingRef.current = true;
              setBusy(true);
              try {
                const payload = {
                  action,
                  items: distribution.allocated.map((row) => ({
                    id: row.task.id,
                    date: action === "backlog" ? null : row.date,
                    expected_date: row.task.date ?? null,
                    expected_minutes: Number(row.task.minutes || 0),
                    expected_updated_at: row.task.updated_at || undefined,
                    expected_allocations_count: Array.isArray(row.task.allocations)
                      ? row.task.allocations.length
                      : 0,
                  })),
                };
                const res = await save<{
                  recovered: string[];
                  changed: Array<{ id: string; reason: string }>;
                  skipped: Array<{ id: string; reason: string }>;
                  failed: Array<{ id: string; reason: string }>;
                  unscheduled: Array<{ id: string; reason: string }>;
                }>("planner/recover-batch", payload, "POST");

                if (!res) {
                  setLastSummary("Could not recover tasks right now. Your selection is kept so you can retry.");
                  toast.error("Could not recover tasks. Please retry.");
                  return;
                }

              const recoveredCount = res.recovered.length;
              const changedCount = res.changed.length;
              const skippedCount = res.skipped.length;
              const failedCount = res.failed.length;
              const unscheduledCount = res.unscheduled.length + distribution.unscheduled.length;

              if (
                failedCount === 0 &&
                changedCount === 0 &&
                skippedCount === 0 &&
                unscheduledCount === 0
              ) {
                toast.success(
                  action === "backlog"
                    ? `Moved ${pluralize(recoveredCount, "task")} to backlog`
                    : `Recovered ${pluralize(recoveredCount, "task")}`,
                );
                close();
                return;
              }

              const parts: string[] = [];
              if (recoveredCount) parts.push(`${recoveredCount} recovered`);
              if (changedCount) parts.push(`${changedCount} changed elsewhere`);
              if (skippedCount) parts.push(`${skippedCount} skipped`);
              if (failedCount) parts.push(`${failedCount} failed`);
              if (unscheduledCount) parts.push(`${unscheduledCount} unscheduled`);
              const summary = parts.join(" · ");
              const reason = res.unscheduled[0]?.reason || res.changed[0]?.reason;
              setLastSummary(
                failedCount
                  ? `${summary}. Failed tasks remain selected so you can retry.`
                  : `${summary}. ${reason || "Unchanged tasks were left untouched."}`,
              );
              setSelected([
                ...res.failed.map((f) => f.id),
                ...res.unscheduled.map((u) => u.id),
                ...distribution.unscheduled.map((u) => u.task.id),
              ]);
              if (failedCount > 0 || changedCount > 0) toast.warning(summary);
              else toast.success(summary);
              } finally {
                submittingRef.current = false;
                setBusy(false);
              }
            }}
          >
            {busy
              ? "Updating…"
              : action === "backlog"
                ? `Move ${distribution.allocated.length} to backlog`
                : `Apply to ${distribution.allocated.length} ${distribution.allocated.length === 1 ? "task" : "tasks"}`}
          </Button>
        </div>
      </div>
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
  const [params, setParams] = useSearchParams();
  const overdueOnly = params.get("filter") === "overdue";
  const [selectedTab, selectTab] = useState<PlannerTab>("Today");
  const tab = overdueOnly ? "Backlog" : selectedTab;
  function view(next: PlannerTab) {
    selectTab(next);
    if (overdueOnly) {
      const updated = new URLSearchParams(params);
      updated.delete("filter");
      setParams(updated, { replace: true });
    }
  }
  const
    [edit, set] = useState<Task | null>(),
    [newTaskDate, setNewTaskDate] = useState<string | null>(null),
    [generate, plan] = useState(false),
    [routineModal, setRoutineModal] = useState(false),
    [recoverOpen, setRecoverOpen] = useState(false),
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
  const overdueSummary = classifyOverdueTasks(data || [], today);
  const overdueCount = overdueSummary.untimed.length;
  const overdueTotal = overdueSummary.all.length;
  const overdueManualCount = overdueSummary.manual.length;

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
            {overdueTotal > 0 && (
              <>
                {" "}·{" "}
                <span>
                  {overdueTotal} overdue · {overdueCount} eligible for auto-recovery
                  {overdueManualCount > 0 ? ` · ${overdueManualCount} require manual rescheduling` : ""}
                </span>
              </>
            )}
          </p>
        </div>
        {overdueCount > 0 && (
          <Button
            variant="secondary"
            onClick={() => setRecoverOpen(true)}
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

      {overdueOnly && data ? (
        <>
          <div className="row wrap">
            <h2 className="grow">Overdue tasks</h2>
            <Button variant="ghost" onClick={() => view("Backlog")}>Show full backlog</Button>
          </div>
          {!overdueTotal && <p role="status">No overdue tasks.</p>}
          {overdueCount > 0 && <>
            <h3>Eligible for auto-recovery</h3>
            <Tasks items={overdueSummary.untimed} edit={set} />
          </>}
          {overdueManualCount > 0 && <>
            <h3>Manual rescheduling required</h3>
            <Tasks items={overdueSummary.manual} edit={set} />
          </>}
        </>
      ) : data ? <Tasks items={items} edit={set} /> : <ListPageSkeleton kind="planner" section error={error} />}
      {generate && <Generate close={() => plan(false)} />}
      {routineModal && <Routines close={() => setRoutineModal(false)} />}
      {recoverOpen && data && (
        <RecoverOverdueModal
          overdue={overdueSummary.untimed}
          allTasks={data}
          today={today}
          prefs={prefs.data}
          prefsError={Boolean(prefs.isError)}
          onRetryPrefs={() => void prefs.refetch()}
          close={() => setRecoverOpen(false)}
        />
      )}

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
