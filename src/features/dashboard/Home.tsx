import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Circle, X } from "lucide-react";
import type { Prefs } from "../../lib/preferences";
import { useAuth, useData } from "../../services/api";
import { Icon } from "../../components/ui/common";
import { studyToday } from "../../lib/date";
import { DashboardSkeleton } from "../../components/ui/Skeletons";
import {
  latest,
  type AnalyticsData,
  type Full,
  type MistakeItem,
  type Note,
  type Path,
  type PracticeItem,
  type Summary,
} from "../../types";
import { type Task } from "../planner/Planner";
import { compareTasks, instant, nextTimelineBoundary } from "../../lib/studySchedule";
import { archivedCourseIds, recommendNextPractice } from "../../lib/workload";
import { classifyOverdueTasks } from "../../lib/plan";
import { DashboardGreeting } from "./components/DashboardGreeting";
import { ContinueLearningHero } from "./components/ContinueLearningHero";
import { QuickStudyControl } from "./components/QuickStudyControl";
import { ActiveCourseCard } from "./components/ActiveCourseCard";
import { TodayTimeline } from "./components/TodayTimeline";
import { WeeklyActivity } from "./components/WeeklyActivity";
import { ContinueWork } from "./components/ContinueWork";

export default function Home() {
  const user = useAuth((s) => s.user)!;
  const library = useData<Summary[]>("courses");
  const courses = library.data;
  const tasks = useData<Task[]>("tasks");
  const prefs = useData<Prefs>("preferences").data;
  const stats = useData<AnalyticsData>("analytics");
  const paths = useData<Path[]>("paths");
  const exercises = useData<PracticeItem[]>("practice");
  const mistakes = useData<MistakeItem[]>("mistakes");
  const notes = useData<Note[]>("notes");

  const focusKey = "currio:focus:" + user.id;
  const [focusCourseId, setFocusCourseId] = useState(() => {
    try {
      return localStorage.getItem(focusKey) || "";
    } catch {
      return "";
    }
  });

  const activeCourses = courses?.filter((c) => !c.archived) || [];
  const incompleteActive = activeCourses.filter(
    (c) => c.count && (!c.total || c.done < c.total),
  );
  const todayDate = studyToday(prefs?.timezone);
  const [now, tick] = useState(Date.now);

  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) tick(Date.now());
    };
    const timer = window.setInterval(refresh, 30000);
    const nextEdge = tasks.data
      ? nextTimelineBoundary(tasks.data, todayDate, now, prefs?.timezone)
      : null;
    const edgeTimer =
      nextEdge !== null && nextEdge > now
        ? window.setTimeout(refresh, Math.min(nextEdge - now + 250, 60 * 60000))
        : null;
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      if (edgeTimer !== null) clearTimeout(edgeTimer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [tasks.data, todayDate, now, prefs?.timezone]);

  function priority(task: Task) {
    if (task.date === todayDate && task.startMinute != null && task.timeZone) {
      try {
        const start = instant(task.date, task.startMinute, task.timeZone);
        if (now >= start && now < start + task.minutes * 60000) return 0;
      } catch {
        /* Legacy appointments can lack a valid time. */
      }
    }
    return task.date === todayDate ? 2 : 1;
  }

  const scheduled = tasks.data
    ?.filter(
      (t) =>
        !t.done &&
        t.date &&
        t.date <= todayDate &&
        incompleteActive.some((c) => c.id === t.course_id),
    )
    .sort((a, b) => priority(a) - priority(b) || compareTasks(a, b));

  const chosen = incompleteActive.find((c) => c.id === focusCourseId);
  const current =
    chosen ??
    incompleteActive.find((c) => c.id === scheduled?.[0]?.course_id) ??
    incompleteActive.find((c) => c.lastLessonId) ??
    incompleteActive[0] ??
    activeCourses.find((c) => !c.count);

  const block = scheduled?.find((t) => t.course_id === current?.id);
  const blockStatus = block
    ? priority(block) === 0
      ? "now"
      : block.date === todayDate
        ? "today"
        : "overdue"
    : undefined;

  const full = useData<Full>("courses/" + current?.id, !!current?.count);
  const pending = full.data?.modules
    .flatMap((m) => m.lessons)
    .filter((l) => !l.progress?.completed);
  const recent = full.data && latest(full.data);
  const lesson =
    pending?.find(
      (l) => l.id === (block?.lesson_id || block?.allocations?.[0]?.lessonId),
    ) ??
    (recent?.required && !recent.progress?.completed ? recent : undefined) ??
    pending?.find((l) => l.required) ??
    pending?.[0];
  const module = full.data?.modules.find((m) => m.id === lesson?.module_id);

  const archivedSet = archivedCourseIds((courses || []) as unknown as Record<string, unknown>[]);
  const practiceRec = recommendNextPractice(exercises.data || [], {
    todayDate,
    currentLessonId: lesson?.id,
    focusCourseId: chosen?.id ?? current?.id ?? null,
    archivedCourseIds: archivedSet,
  });
  const practice = practiceRec?.item;
  const practiceReason = practiceRec?.reason;
  const unresolved = mistakes.data?.filter(
    (m) => !m.resolved && (!chosen || m.course_id === chosen.id),
  );
  const path = paths.data?.find((p) => !p.archived);

  const key = "currio:onboarding-dismissed:" + user.id;
  const [hidden, hide] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });

  // Progressive readiness: block ONLY on primary course list + current course detail + tasks.
  // Secondary widgets (analytics, paths, notes, practice, mistakes) load/fail independently.
  const criticalError = library.error || tasks.error || full.error;
  if (
    criticalError ||
    !courses ||
    !tasks.data ||
    (current?.count && !full.data)
  ) {
    return <DashboardSkeleton error={criticalError} />;
  }

  const a = stats.data;
  const today = tasks.data
    .filter((t) => t.date === todayDate)
    .sort(compareTasks);
  const overdueSummary = classifyOverdueTasks(tasks.data, todayDate);
  const overdue = overdueSummary.all.length;
  const activeCount = activeCourses.length;
  const firstName =
    user.name === user.email?.split("@")[0]
      ? "learner"
      : user.name.split(" ")[0] || "learner";

  const steps = [
    ["Add a course", !!activeCount, "/courses"],
    ["Schedule a study task", !!tasks.data.length, "/planner"],
    [
      "Study your first lesson",
      !!current?.accessed,
      current?.count
        ? "/courses/" + current.id + "/learn/current"
        : "/courses",
    ],
  ] as const;
  const doneSteps = steps.filter((s) => s[1]).length;
  const checklist = !hidden && steps.some(([, done]) => !done) && (
    <section className="checklist db-checklist">
      <div className="row checklist-head">
        <h3 className="grow">Getting started</h3>
        <span className="desk-mono-meta tabular">
          {doneSteps} / {steps.length}
        </span>
        <Icon
          title="Dismiss checklist"
          onClick={() => {
            hide(true);
            try {
              localStorage.setItem(key, "1");
            } catch {
              /* session only */
            }
          }}
        >
          <X />
        </Icon>
      </div>
      <div className="checklist-items">
        {steps.map(([text, done, url]) => (
          <Link
            className={`row checklist-item${done ? " is-done" : ""}`}
            key={text}
            to={url}
          >
            {done ? (
              <CheckCircle2 aria-label="Done" />
            ) : (
              <Circle aria-label="Pending" />
            )}
            <span>{text}</span>
          </Link>
        ))}
      </div>
    </section>
  );

  const handleSelectFocus = (nextId: string) => {
    setFocusCourseId(nextId);
    try {
      localStorage.setItem(focusKey, nextId);
    } catch {
      /* session only */
    }
  };

  return (
    <div className="db-root">
      <DashboardGreeting
        firstName={firstName}
        hasAccessed={Boolean(current?.accessed)}
        todayDate={todayDate}
        prefs={prefs}
        todaySeconds={a?.days[todayDate] || 0}
        streakDays={a?.streak_days || 0}
        todayTaskCount={today.length}
        dueCards={a?.due_cards || 0}
      />

      <ContinueLearningHero
        current={current}
        lesson={lesson}
        module={module}
        block={block}
        blockStatus={blockStatus}
        chosen={chosen}
        incompleteActive={incompleteActive}
        activeCount={activeCount}
        path={path}
        onSelectFocus={handleSelectFocus}
      />

      <QuickStudyControl courseId={current?.id} lessonId={lesson?.id} />

      {!activeCount && checklist}

      <div className="db-main-grid">
        <TodayTimeline
          tasks={today}
          overdueCount={overdue}
          overdueRecoverable={overdueSummary.untimed.length}
          overdueManual={overdueSummary.manual.length}
          todayDate={todayDate}
          timezone={prefs?.timezone}
          now={now}
        />

        {a ? (
          <WeeklyActivity stats={a} todayDate={todayDate} />
        ) : stats.error ? (
          <section className="db-section db-activity" aria-label="Weekly activity">
            <div className="desk-section-head">
              <h2>Activity</h2>
              <Link className="desk-section-link" to="/analytics">
                Analytics
              </Link>
            </div>
            <p className="text-sm muted">
              Study activity could not be loaded right now. You can still resume your lesson and plan today.
            </p>
          </section>
        ) : null}
      </div>

      {activeCount > 0 && (
        <section className="db-section db-courses-section" aria-label="Active courses">
          <div className="desk-section-head">
            <div className="row !gap-2 items-baseline">
              <h2>Active courses</h2>
              <span className="desk-mono-count tabular">{activeCount}</span>
            </div>
            <Link className="desk-section-link" to="/courses">
              View all
            </Link>
          </div>
          <div className="db-courses-grid">
            {activeCourses.slice(0, 6).map((course) => (
              <ActiveCourseCard key={course.id} course={course} />
            ))}
          </div>
        </section>
      )}

      {checklist && current && checklist}

      {a && (
        <ContinueWork
          stats={a}
          notes={notes.data}
          practice={practice}
          practiceReason={practiceReason}
          unresolvedMistakes={unresolved}
          path={path}
          hasActiveCourse={activeCount > 0}
        />
      )}
    </div>
  );
}
