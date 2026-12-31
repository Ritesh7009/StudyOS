import { countsTowardStudy } from "../../lib/workload";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  CheckCircle2,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Square,
  Timer as TimerIcon,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { download, useAuth, useData, save } from "../../services/api";
import { Button } from "../../components/ui/button";
import { mins } from "../../components/ui/common";
import { motion } from "motion/react";
import { SpotlightCard } from "../../components/ui/effects";
import { SPRING_SNAPPY } from "../../components/ui/Motion";
import { AdaptiveSlider, NumberFlow } from "../../components/ui/flagship";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import { buildQuickStudyPlan, clampStudyMinutes } from "../../lib/quickStudy";
import { formatDurationMinutes } from "../../lib/format";
import { isLessonTimerRunning } from "../../lib/studyClock";
import { safeRemoveStorageItem, safeSetStorageItem } from "../../lib/storage";
import { confirmDialog } from "../../stores/confirm";
import type { Task } from "./Planner";
import { formatCalendarDate as day } from "../../lib/date";
import {
  latest,
  type AnalyticsData,
  type Full,
  type MistakeItem,
  type PracticeItem,
  type QuickStudyStep,
  type Summary,
} from "../../types";

type ActiveSession = {
  id: string;
  timerId: string;
  steps: QuickStudyStep[];
  currentIndex: number;
  running: boolean;
  elapsedSeconds: number;
  startedAt: number | null;
  plannedMinutes: number;
  date?: string;
  pendingSave?: boolean;
};

function storageKey(uid: string) {
  return `currio:quick-study:${uid}`;
}

function makeTimerId() {
  return ("qs_" + crypto.randomUUID().replace(/-/g, "")).slice(0, 40);
}

export default function QuickStudy() {
  const user = useAuth((s) => s.user)!;
  const [params] = useSearchParams();
  const initialMin = clampStudyMinutes(Number(params.get("minutes") || 30));

  const courses = useData<Summary[]>("courses");
  const currentCourse =
    courses.data?.find(c=>c.id===params.get("course") && !c.archived && c.count && (!c.total || c.done<c.total)) ??
    courses.data?.find((c) => c.lastLessonId && !c.archived && c.done < c.total) ??
    courses.data?.find((c) => c.count > 0 && !c.archived && c.done < c.total) ??
    null;
  const full = useData<Full>("courses/" + currentCourse?.id, !!currentCourse?.count);
  const lessons = full.data?.modules.flatMap(m => m.lessons) ?? [];
  const recent = full.data ? latest(full.data) : null;
  const currentLesson = lessons.find(l => l.id === params.get("lesson") && !l.progress?.completed)
    ?? (recent && !recent.progress?.completed ? recent : lessons.find(l => !l.progress?.completed));
  const analytics = useData<AnalyticsData>("analytics");
  const practice = useData<PracticeItem[]>("practice");
  const tasks = useData<Task[]>("tasks");
  const mistakes = useData<MistakeItem[]>("mistakes");

  const [targetMinutes, setTargetMinutes] = useState(initialMin);
  const [minutesDraft, setMinutesDraft] = useState<string | null>(null);
  const [draftSteps, setDraftSteps] = useState<QuickStudyStep[] | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(() => {
    try {
      const raw = localStorage.getItem(storageKey(user.id));
      if (!raw) return null;
      return JSON.parse(raw) as ActiveSession;
    } catch {
      return null;
    }
  });
  const [summary, setSummary] = useState<{
    actualSeconds: number;
    completedCount: number;
    totalCount: number;
    logged: boolean;
  } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [saving, setSaving] = useState(false);
  const loggingRef = useRef(false);

  const [today, setToday] = useState(() => day());
  useEffect(() => {
    const syncDay = () => {
      const next = day();
      setToday((prev) => (prev === next ? prev : next));
    };
    const id = window.setInterval(syncDay, 60_000);
    window.addEventListener("focus", syncDay);
    return () => {
      window.clearInterval(id);
      window.removeEventListener("focus", syncDay);
    };
  }, []);

  const recommended = useMemo(() => {
    const active = new Set(courses.data?.filter(c => !c.archived).map(c => c.id));
    // Only infer practice scheduling from incomplete Practice tasks matched to the exact lesson.
    // Never copy unrelated course-level or video-lesson task dates onto other practice exercises.
    const earliestPracticeTaskByLesson = new Map<string, string>();
    for (const t of tasks.data || []) {
      if (t.done || t.cancelled || !t.date || !t.lesson_id || t.kind !== "Practice") continue;
      const prev = earliestPracticeTaskByLesson.get(t.lesson_id);
      if (!prev || t.date < prev) earliestPracticeTaskByLesson.set(t.lesson_id, t.date);
    }
    const pendingPractice = (practice.data || [])
      .filter(p => !p.done && (!p.course_id || active.has(p.course_id)))
      .map((p) => ({
        id: p.id,
        title: p.title,
        done: p.done,
        week: p.week,
        course_id: p.course_id,
        lesson_id: p.lesson_id,
        created_at: p.created_at,
        scheduled_date:
          p.scheduled_date ??
          (p.lesson_id ? earliestPracticeTaskByLesson.get(p.lesson_id) : undefined) ??
          null,
      }));
    const unresolvedMistakes = (mistakes.data || [])
      .filter(m => !m.resolved && (!m.course_id || active.has(m.course_id)))
      .map((m) => ({
        id: m.id,
        title: m.title,
        topic: m.topic,
        resolved: m.resolved,
        course_id: m.course_id,
        next_review: m.next_review,
      }));
    const todayTasks = (tasks.data || [])
      .filter((t) => !!t.date && t.date <= today && !t.done && !t.cancelled && countsTowardStudy(t.kind))
      .map((t) => ({
        id: t.id,
        title: t.title,
        minutes: t.minutes,
        done: t.done,
        date: t.date,
        course_id: t.course_id,
        lesson_id: t.lesson_id,
      }));
    const revisitLessons = full.data
      ? full.data.modules
          .flatMap((m) => m.lessons)
          .filter(
            (l) =>
              l.progress?.understanding === "revisit" ||
              l.progress?.understanding === "partial",
          )
          .map((l) => ({ id: l.id, course_id: full.data!.id, title: l.title }))
      : [];

    return buildQuickStudyPlan({
      targetMinutes,
      today,
      currentCourse,
      currentLesson: currentLesson
        ? {
            id: currentLesson.id,
            title: currentLesson.title,
            duration: currentLesson.duration,
            seconds: currentLesson.progress?.seconds || 0,
            completed: currentLesson.progress?.completed,
          }
        : null,
      dueCards: analytics.data?.due_cards || 0,
      pendingPractice,
      unresolvedMistakes,
      revisitLessons,
      todayTasks,
    });
  }, [
    targetMinutes,
    today,
    currentCourse,
    currentLesson,
    analytics.data?.due_cards,
    practice.data,
    courses.data,
    mistakes.data,
    tasks.data,
    full.data,
  ]);

  const plan = draftSteps ?? recommended;

  useEffect(() => {
    if (session) safeSetStorageItem(storageKey(user.id), JSON.stringify(session));
    else safeRemoveStorageItem(storageKey(user.id));
    window.dispatchEvent(new Event("currio:timer-change"));
  }, [session, user.id]);

  useEffect(() => {
    if (!session?.running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [session?.running]);

  const activeSeconds = session
    ? session.elapsedSeconds +
      (session.running && session.startedAt
        ? Math.max(0, Math.floor((now - session.startedAt) / 1000))
        : 0)
    : 0;

  function startSession() {
    if (!plan.length) return;
    // Prevent simultaneous study timers by checking the lesson timer's real StudyInterval shape.
    try {
      const existingTimer = localStorage.getItem(`currio:timer:${user.id}`);
      if (isLessonTimerRunning(existingTimer)) {
        toast.info("Pause your lesson timer first to avoid counting study time twice.");
        return;
      }
    } catch {
      // Ignore storage read errors
    }
    const next: ActiveSession = {
      id: crypto.randomUUID(),
      timerId: makeTimerId(),
      steps: plan.map((s) => ({ ...s, done: false })),
      currentIndex: 0,
      running: true,
      elapsedSeconds: 0,
      startedAt: Date.now(),
      plannedMinutes: plan.reduce((sum, s) => sum + s.minutes, 0),
      date: day(),
      pendingSave: false,
    };
    setSummary(null);
    setSession(next);
  }

  function togglePause() {
    if (!session) return;
    if (session.running) {
      const added = session.startedAt
        ? Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000))
        : 0;
      setSession({
        ...session,
        running: false,
        startedAt: null,
        elapsedSeconds: session.elapsedSeconds + added,
      });
    } else {
      setSession({
        ...session,
        running: true,
        startedAt: Date.now(),
      });
    }
  }

  function advanceStep(markDone: boolean) {
    if (!session) return;
    const nextSteps = session.steps.map((s, idx) =>
      idx === session.currentIndex ? { ...s, done: markDone || s.done } : s,
    );
    const nextIndex = session.currentIndex + 1;
    if (nextIndex >= nextSteps.length) {
      void finishSession(nextSteps);
      return;
    }
    setSession({
      ...session,
      steps: nextSteps,
      currentIndex: nextIndex,
    });
  }

  async function finishSession(overrideSteps?: QuickStudyStep[]) {
    if (!session || loggingRef.current) return;
    loggingRef.current = true;
    setSaving(true);
    try {
      const finalSteps = overrideSteps || session.steps;
      const totalSec = session.pendingSave
        ? session.elapsedSeconds
        : session.elapsedSeconds +
          (session.running && session.startedAt
            ? Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000))
            : 0);
      const cappedSec = Math.min(86400, totalSec);
      const sessionDate = session.date || day();
      if (cappedSec >= 30) {
        const res = await save("sessions", {
          timer_id: session.timerId,
          date: sessionDate,
          seconds: cappedSec,
        });
        if (!res) {
          setSession({
            ...session,
            steps: finalSteps,
            running: false,
            startedAt: null,
            elapsedSeconds: cappedSec,
            date: sessionDate,
            pendingSave: true,
          });
          toast.error("Session could not be synced yet. It is kept on this device so you can retry or export it.");
          return;
        }
      }
      setSummary({
        actualSeconds: cappedSec,
        completedCount: finalSteps.filter((s) => s.done).length,
        totalCount: finalSteps.length,
        logged: cappedSec >= 30,
      });
      setSession(null);
    } finally {
      setSaving(false);
      loggingRef.current = false;
    }
  }

  async function discardPendingSession() {
    if (
      !session ||
      !(await confirmDialog({
        title: "Discard unsaved session?",
        description:
          "This removes the completed Quick Study session from this device without adding it to Analytics.",
        confirmLabel: "Discard session",
        destructive: true,
      }))
    ) {
      return;
    }
    setSession(null);
  }

  if (!courses.data || !analytics.data || !practice.data || !tasks.data) {
    return (
      <ListPageSkeleton
        kind="planner"
        error={courses.error || analytics.error || practice.error || tasks.error}
      />
    );
  }

  const fmtClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  return (
    <div className="stack">
      <header className="row wrap !gap-3">
        <div className="grow stack !gap-0.5">
          <h1>Quick Study</h1>
          <p className="text-sm muted">
            Study sessions based on your current plan, due reviews, practice
            items, and Mistake Notebook.
          </p>
        </div>
        <Button variant="ghost" asChild>
          <Link to="/">Back to Home</Link>
        </Button>
      </header>

      {summary && (
        <SpotlightCard as="section" className="card stack">
          <div className="row !gap-2">
            <CheckCircle2 className="w-5 h-5 text-[var(--green)]" />
            <h2>Session complete</h2>
          </div>
          <div className="kpi-strip">
            <div className="kpi-cell">
              <small>Active study time</small>
              <strong className="tabular">{mins(summary.actualSeconds)}</strong>
            </div>
            <div className="kpi-cell">
              <small>Activities completed</small>
              <strong className="tabular">
                <NumberFlow value={summary.completedCount} /> / {summary.totalCount}
              </strong>
            </div>
            <div className="kpi-cell">
              <small>Session log</small>
              <strong>
                {summary.logged
                  ? "Saved to Analytics"
                  : summary.actualSeconds < 30
                    ? "Under 30s (not logged)"
                    : "Not logged"}
              </strong>
            </div>
          </div>
          <div className="row wrap !gap-2">
            <Button onClick={() => setSummary(null)}>Plan another session</Button>
            <Button variant="secondary" asChild>
              <Link to="/analytics">View Analytics</Link>
            </Button>
          </div>
        </SpotlightCard>
      )}

      {session ? (
        session.pendingSave ? (
          <SpotlightCard as="section" className="card stack">
            <div className="row wrap !gap-3">
              <TimerIcon className="w-5 h-5 text-[var(--amber)]" />
              <div className="grow">
                <small className="uppercase tracking-wider muted">
                  Waiting to sync
                </small>
                <h2>Session kept on this device</h2>
                <small className="muted">
                  Could not save to Analytics yet. Retry when your connection or account access is ready.
                </small>
              </div>
              <div className="text-right">
                <div className="text-2xl font-mono font-semibold tabular">
                  {mins(session.elapsedSeconds)}
                </div>
                <small className="muted">
                  {session.steps.filter((s) => s.done).length} / {session.steps.length} done
                </small>
              </div>
            </div>
            <div className="row wrap !gap-2">
              <Button disabled={saving} onClick={() => void finishSession()}>
                <RotateCcw />
                {saving ? "Saving…" : "Retry saving"}
              </Button>
              <Button
                variant="secondary"
                onClick={() =>
                  download(`quick-study-${session.date || day()}.json`, {
                    timer_id: session.timerId,
                    date: session.date || day(),
                    seconds: session.elapsedSeconds,
                    steps: session.steps,
                  })
                }
              >
                Export session
              </Button>
              <Button variant="ghost" disabled={saving} onClick={() => void discardPendingSession()}>
                <Trash2 />
                Discard session
              </Button>
            </div>
          </SpotlightCard>
        ) : (
        <SpotlightCard as="section" className="card stack">
          <div className="row wrap !gap-3">
            <TimerIcon className="w-5 h-5 text-[var(--accent)]" />
            <div className="grow">
              <small className="uppercase tracking-wider muted">
                Activity {session.currentIndex + 1} of {session.steps.length}
              </small>
              <h2>{session.steps[session.currentIndex]?.title}</h2>
              <small className="muted">
                {session.steps[session.currentIndex]?.subtitle} · planned{" "}
                {session.steps[session.currentIndex]?.minutes} min
              </small>
            </div>
            <div className="text-right">
              <div className="text-2xl font-mono font-semibold tabular">
                {fmtClock(activeSeconds)}
              </div>
              <small className="muted">
                {session.running ? "Active (paused time excluded)" : "Paused"}
              </small>
            </div>
          </div>

          <div className="row wrap !gap-2">
            <Button asChild>
              <Link to={session.steps[session.currentIndex]?.href || "/"}>
                Open activity
                <ExternalLink />
              </Link>
            </Button>
            <Button variant="secondary" onClick={togglePause}>
              {session.running ? <Pause /> : <Play />}
              {session.running ? "Pause" : "Resume"}
            </Button>
            <Button variant="secondary" onClick={() => advanceStep(true)}>
              <CheckCircle2 />
              Mark done &amp; next
            </Button>
            <Button variant="ghost" onClick={() => advanceStep(false)}>
              <SkipForward />
              Skip
            </Button>
            <Button variant="ghost" disabled={saving} onClick={() => void finishSession()}>
              <Square />
              {saving ? "Saving…" : "End session"}
            </Button>
          </div>

          <div className="stack !gap-1.5 pt-2">
            {session.steps.map((s, idx) => (
              <div key={s.id} className="line row text-sm !gap-2">
                <span className="muted font-mono text-xs w-6">{idx + 1}.</span>
                <span
                  className={
                    "grow truncate " +
                    (idx === session.currentIndex ? "font-semibold" : "") +
                    (s.done ? " line-through opacity-60" : "")
                  }
                >
                  {s.title}
                </span>
                <small className="tabular muted">{formatDurationMinutes(s.minutes)}</small>
              </div>
            ))}
          </div>
        </SpotlightCard>
        )
      ) : (
        <section className="card stack">
          <div className="row wrap !gap-2 items-center">
            <strong className="text-sm grow">How much time do you have?</strong>
            <div className="row wrap !gap-1.5">
              <div className="currio-seg" role="group" aria-label="Session duration">
                {[15, 30, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    className="currio-seg-btn tabular"
                    aria-pressed={targetMinutes === m}
                    onClick={() => {
                      setTargetMinutes(m);
                      setDraftSteps(null);
                    }}
                  >
                    {targetMinutes === m && (
                      <motion.span
                        layoutId="quick-study-dur-pill"
                        className="currio-seg-thumb"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                      />
                    )}
                    <span className="currio-seg-label">{m} min</span>
                  </button>
                ))}
              </div>
              <label className="row !gap-1 text-xs">
                <span className="muted shrink-0">Custom</span>
                <input
                  type="number"
                  min={5}
                  max={240}
                  value={minutesDraft ?? targetMinutes}
                  inputMode="numeric"
                  onBlur={() => setMinutesDraft(null)}
                  aria-label="Custom session minutes"
                  onChange={(e) => {
                    setMinutesDraft(e.target.value);
                    if (!e.target.value) return;
                    setTargetMinutes(clampStudyMinutes(Number(e.target.value)));
                    setDraftSteps(null);
                  }}
                  className="!w-24"
                />
              </label>
            </div>
          </div>

          <AdaptiveSlider
            label="Session length"
            min={5}
            max={180}
            step={5}
            value={Math.min(180, targetMinutes)}
            formatValue={(v) => formatDurationMinutes(v)}
            onChange={(next) => {
              setTargetMinutes(clampStudyMinutes(next));
              setDraftSteps(null);
            }}
          />

          <div className="stack !gap-2">
            {plan.map((step, idx) => (
              <div key={step.id} className="line row wrap !gap-2 text-sm">
                <div className="grow min-w-0">
                  <div className="font-medium truncate">{step.title}</div>
                  <small className="muted">{step.subtitle}</small>
                </div>
                <label className="row !gap-1 text-xs tabular">
                  <input
                    type="number"
                    min={1}
                    max={180}
                    aria-label={`Minutes for ${step.title}`}
                    value={step.minutes}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(180, Math.round(Number(e.target.value) || 1)));
                      setDraftSteps(
                        plan.map((s, i) => (i === idx ? { ...s, minutes: val } : s)),
                      );
                    }}
                    className="w-16"
                  />
                  <span>min</span>
                </label>
                {plan.length > 1 && (
                  <Button
                    variant="ghost"
                    aria-label={`Remove ${step.title}`}
                    onClick={() =>
                      setDraftSteps(plan.filter((_, i) => i !== idx))
                    }
                  >
                    <Trash2 />
                  </Button>
                )}
              </div>
            ))}
          </div>

          <div className="row wrap !gap-2">
            <Button onClick={startSession}>
              <Play />
              Start {plan.reduce((sum, s) => sum + s.minutes, 0)}-minute session
            </Button>
            {draftSteps && (
              <Button variant="ghost" onClick={() => setDraftSteps(null)}>
                <RotateCcw />
                Reset recommendation
              </Button>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
