import { Link } from "react-router-dom";
import {
  ListVideo,
  Plus,
  ArrowRight,
  NotebookPen,
  Video,
  Route,
  Layers,
  Code2,
  ExternalLink,
  CheckCircle2,
  Circle,
  X,
} from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useAuth, useData } from "../../services/api";
import { open } from "../../stores/dialog";
import { Button } from "../../components/ui/button";
import { Loading, mins, time } from "../../components/ui/common";
import {
  latest,
  safeHref,
  type AnalyticsData,
  type Full,
  type Path,
  type Summary,
} from "../../types";
import { Courses, Meter } from "../courses/List";
import { Tasks, day, type Task, type Prefs } from "../planner/Planner";

const Activity = lazy(() =>
  import("../analytics/Analytics").then((m) => ({ default: m.Activity })),
);

export default function Home() {
  const user = useAuth((s) => s.user)!;
  const allCourses = useData<Summary[]>("courses");
  const { error } = allCourses;
  const data = allCourses.data?.slice(0, 6);
  const c = data?.find(course => course.lastLessonId) ?? data?.find(course => course.count) ?? data?.[0];
  const full = useData<Full>("courses/" + c?.id, !!c?.accessed);
  const l = full.data && latest(full.data);
  const tasks = useData<Task[]>("tasks");
  const todayStr = day();
  const today = tasks.data?.filter((t) => t.date === todayStr) || [];
  const overdue =
    tasks.data?.filter((t) => t.date && t.date < todayStr && !t.done).length || 0;
  const prefs = useData<Prefs>("preferences");
  const analytics = useData<AnalyticsData>("analytics");
  const paths = useData<Path[]>("paths");
  const dismissKey = `currio:onboarding-dismissed:${user.id}`;
  const [onboardingDismissed, setOnboardingDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(dismissKey) === "1";
    } catch {
      return false;
    }
  });

  if (!data || !analytics.data || !tasks.data || !paths.data || !prefs.data || error || analytics.error || tasks.error || paths.error || prefs.error || full.error) return <Loading error={error || analytics.error || tasks.error || paths.error || prefs.error || full.error} />;

  const activePath = paths.data?.find((p) => !p.archived);
  const pathCourses = activePath
    ? activePath.courses.flatMap(
        (id) => allCourses.data?.filter((x) => x.id === id) || [],
      )
    : [];
  const pathDone = pathCourses.reduce((n, x) => n + x.done, 0);
  const pathTotal = pathCourses.reduce((n, x) => n + x.total, 0);
  const activeCoursePct = c ? Math.round((100 * c.done) / (c.total || 1)) : 0;

  const totalCourses = allCourses.data?.length || 0;
  const totalLessons = (allCourses.data || []).reduce((n, x) => n + (x.count || 0), 0);
  const hasGoal = Boolean(prefs.data?.daily && prefs.data.daily > 0 && prefs.data.days?.length > 0);
  const hasTask = (tasks.data?.length || 0) > 0;
  const hasStartedLearning = Boolean(
    allCourses.data?.some((x) => x.accessed || x.done > 0) ||
      (analytics.data?.weekly_seconds || 0) > 0,
  );
  const checklist = [
    {
      id: "course",
      label: "Create a course or import a playlist",
      done: totalCourses > 0,
      action: () => open("course"),
      actionLabel: "Create",
    },
    {
      id: "lesson",
      label: "Add or import at least one lesson",
      done: totalLessons > 0,
      to: c ? `/courses/${c.id}/build` : "/courses",
      actionLabel: "Add",
    },
    {
      id: "goal",
      label: "Confirm your daily study goal",
      done: hasGoal,
      to: "/settings",
      actionLabel: "Settings",
    },
    {
      id: "task",
      label: "Schedule a study task",
      done: hasTask,
      to: "/planner",
      actionLabel: "Planner",
    },
    {
      id: "learn",
      label: "Start your first learning session",
      done: hasStartedLearning,
      to: c && c.count > 0 ? `/courses/${c.id}/learn/current` : "/courses",
      actionLabel: "Start",
    },
  ];
  const doneSteps = checklist.filter((item) => item.done).length;
  const showChecklist = !onboardingDismissed && doneSteps < checklist.length;

  function dismissOnboarding() {
    setOnboardingDismissed(true);
    try {
      localStorage.setItem(dismissKey, "1");
    } catch {
      // ignore storage errors
    }
  }

  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <small className="block mb-0.5">
            {new Date().toLocaleDateString(undefined, {
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </small>
          <h1>
            Welcome{c?.accessed ? " back" : ""}, {user.name.split(" ")[0]}
          </h1>
        </div>
        {overdue > 0 && (
          <Button variant="secondary" asChild>
            <Link to="/planner">
              {overdue} overdue task{overdue === 1 ? "" : "s"}
            </Link>
          </Button>
        )}
      </div>

      <div className="kpi-strip">
        <div className="kpi-cell">
          <small>This week</small>
          <strong className="tabular">
            {mins(analytics.data?.weekly_seconds || 0)}
          </strong>
          <small>Recorded study time</small>
        </div>
        <div className="kpi-cell">
          <small>Learning streak</small>
          <strong className="tabular">
            {analytics.data?.streak_days || 0}d
          </strong>
          <small className="tabular">
            Best · {analytics.data?.longest_streak || 0}d
          </small>
        </div>
        <div className="kpi-cell">
          <small>Due for revision</small>
          <strong className="tabular">{analytics.data?.due_cards || 0}</strong>
          <small>
            <Link className="link" to="/revision">
              Open queue
            </Link>
          </small>
        </div>
        <div className="kpi-cell">
          <small>Active course</small>
          <strong className="tabular">{activeCoursePct}%</strong>
          <small className="truncate">
            {c ? `${c.done}/${c.total} lessons` : "No active course"}
          </small>
        </div>
      </div>

      <div className="home">
        <section className="stack">
          <div className="banner stack">
            {full.isPending && c?.lastLessonId ? <Loading /> : l && c ? (
              <>
                <small>Continue learning</small>
                <h2>{c.title}</h2>
                <div className="text-sm text-[#f4f2ea]/90">
                  {l.title} ·{" "}
                  <span className="tabular">{time(l.progress?.seconds || 0)}</span>
                </div>
                <Meter {...c} />
                <div className="row wrap">
                  <Button asChild>
                    <Link to={"/courses/" + c.id + "/learn/" + l.id}>
                      Resume lesson
                      <ArrowRight />
                    </Link>
                  </Button>
                  <Button variant="secondary" asChild>
                    <Link to={"/courses/" + c.id + "/build"}>Open builder</Link>
                  </Button>
                </div>
              </>
            ) : (
              <>
                <h2>
                  {c
                    ? "Add your next lesson"
                    : "Build your first structured course"}
                </h2>
                <p>
                  Import a YouTube playlist or organize videos, documentation,
                  coding exercises, and notes.
                </p>
                <div className="row wrap">
                  <Button onClick={() => open("playlist")}>
                    <ListVideo />
                    Import playlist
                  </Button>
                  <Button variant="secondary" onClick={() => open("course")}>
                    <Plus />
                    Create course
                  </Button>
                  <Button variant="ghost" asChild>
                    <Link to="/paths">Browse learning paths</Link>
                  </Button>
                </div>
              </>
            )}
          </div>

          {showChecklist && (
            <section className="card stack" aria-label="Getting started checklist">
              <div className="row wrap">
                <div className="grow min-w-0">
                  <h3>Getting started</h3>
                  <small className="tabular">
                    {doneSteps} of {checklist.length} completed · you can restore this in Settings
                  </small>
                </div>
                <Button
                  variant="ghost"
                  className="icon"
                  title="Dismiss checklist"
                  aria-label="Dismiss getting started checklist"
                  onClick={dismissOnboarding}
                >
                  <X />
                </Button>
              </div>
              <progress
                value={doneSteps}
                max={checklist.length}
                aria-label="Getting started progress"
              />
              <div>
                {checklist.map((item) => (
                  <div className="line row wrap" key={item.id}>
                    {item.done ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                    ) : (
                      <Circle className="w-4 h-4 shrink-0 muted" />
                    )}
                    <span
                      className={
                        "grow text-sm " + (item.done ? "line-through muted" : "")
                      }
                    >
                      {item.label}
                    </span>
                    {!item.done &&
                      (item.to ? (
                        <Link className="link text-xs" to={item.to}>
                          {item.actionLabel}
                        </Link>
                      ) : (
                        <button
                          type="button"
                          className="link text-xs"
                          onClick={item.action}
                        >
                          {item.actionLabel}
                        </button>
                      ))}
                  </div>
                ))}
              </div>
            </section>
          )}

          {activePath && (
            <section className="card stack">
              <div className="row wrap">
                <div className="grow">
                  <small>Active learning path</small>
                  <h3>{activePath.title}</h3>
                </div>
                <Link className="link text-sm" to="/paths">
                  View roadmap
                </Link>
              </div>
              <Meter done={pathDone} total={pathTotal} />
              <small className="tabular">
                {pathCourses.length} courses · {pathDone}/{pathTotal} required
                lessons complete
                {activePath.deadline ? ` · Target ${activePath.deadline}` : ""}
              </small>
            </section>
          )}

          {!!data.length && (
            <>
              <div className="row mt-1">
                <h2 className="grow">Active courses</h2>
                <Link className="link text-sm" to="/courses">
                  View all
                </Link>
              </div>
              <Courses items={data} />
            </>
          )}

          <Suspense fallback={<Loading />}>
            <Activity compact />
          </Suspense>
        </section>

        <aside className="stack">
          <section className="card stack">
            <div className="row">
              <h3 className="grow">Today’s plan</h3>
              <Link aria-label="Open planner" to="/planner">
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
            <p className="tabular text-xs">
              {prefs.data?.daily || 60} min target ·{" "}
              {today.filter((t) => t.done).length}/{today.length} tasks done
            </p>
            <Tasks items={today} />
            <Button variant="secondary" asChild>
              <Link to="/planner">Plan study time</Link>
            </Button>
          </section>

          <section className="card stack">
            <div className="row">
              <h3 className="grow">Revision queue</h3>
              <Layers className="w-4 h-4 muted" />
            </div>
            <p className="text-sm tabular">
              {analytics.data?.due_cards || 0} due today ·{" "}
              {analytics.data?.total_cards || 0} total flashcards
            </p>
            <Button variant="secondary" asChild>
              <Link to="/revision">Review cards</Link>
            </Button>
          </section>

          {!!analytics.data?.recent_resources.length && (
            <section className="card stack">
              <div className="row">
                <h3 className="grow">Recent resources</h3>
                <Link className="link text-xs" to="/resources">
                  Library
                </Link>
              </div>
              <div>
                {analytics.data.recent_resources.slice(0, 4).map((r) => {
                  const href = safeHref(r.url);
                  return (
                    <div className="line row" key={r.id}>
                      <div className="grow min-w-0">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="link text-sm truncate block"
                          >
                            {r.title}
                          </a>
                        ) : (
                          <span className="text-sm truncate block">{r.title}</span>
                        )}
                        <small>{r.kind}</small>
                      </div>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0 muted" />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="stack">
            <h3>Quick actions</h3>
            <div>
              {(
                [
                  ["course", "Create course", Plus],
                  ["playlist", "Import playlist", ListVideo],
                  ["video", "Add video", Video],
                  ["path", "Create learning path", Route],
                  ["note", "Write note", NotebookPen],
                ] as const
              ).map(([mode, label, I]) => (
                <button
                  className="row line w-full interactive text-left text-sm"
                  key={mode}
                  onClick={() => open(mode)}
                >
                  <I className="w-4 h-4 muted" />
                  {label}
                </button>
              ))}
              <Link className="row line w-full interactive text-sm" to="/practice">
                <Code2 className="w-4 h-4 muted" />
                Practice workspace
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
