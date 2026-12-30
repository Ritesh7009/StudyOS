import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  CheckCircle2,
  Circle,
  FileText,
  Layers,
  Plus,
  X,
} from "lucide-react";
import { useState } from "react";
import { motion } from "motion/react";
import { useAuth, useData } from "../../services/api";
import { open } from "../../stores/dialog";
import { Button } from "../../components/ui/button";
import { mins, Icon } from "../../components/ui/common";
import { EASE_CURRIO } from "../../components/ui/Motion";
import { formatDays, formatDurationMinutes } from "../../lib/format";
import { calendarDates, formatDisplayDate, studyToday } from "../../lib/date";
import { SlidingNumber, SpotlightCard } from "../../components/ui/effects";
import { ListStack } from "../../components/ui/flagship";
import { DashboardSkeleton } from "../../components/ui/Skeletons";
import {
  latest,
  type AnalyticsData,
  type Full,
  type Path,
  type Summary,
} from "../../types";
import { Courses, CourseCover, Meter } from "../courses/List";
import { Tasks, type Task } from "../planner/Planner";
import { compareTasks } from "../../lib/studySchedule";

export default function Home() {
  const user = useAuth((s) => s.user)!;
  const library = useData<Summary[]>("courses");
  const courses = library.data;
  const [focusCourseId, setFocusCourseId] = useState<string>("");
  const activeCourses = courses?.filter((c) => !c.archived) || [];
  const incompleteActive = activeCourses.filter((c) => c.total === 0 || c.done < c.total);
  const current =
    activeCourses.find((c) => c.id === focusCourseId) ??
    incompleteActive.find((c) => c.lastLessonId) ??
    incompleteActive.find((c) => c.count) ??
    activeCourses.find((c) => c.lastLessonId) ??
    activeCourses.find((c) => c.count) ??
    activeCourses[0];
  const full = useData<Full>("courses/" + current?.id, !!current?.count);
  const lesson = full.data && latest(full.data);
  const module = full.data?.modules.find((m) => m.id === lesson?.module_id);
  const tasks = useData<Task[]>("tasks");
  const stats = useData<AnalyticsData>("analytics");
  const paths = useData<Path[]>("paths");
  const key = "currio:onboarding-dismissed:" + user.id;
  const [hidden, hide] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  const path = paths.data?.find((p) => !p.archived);
  const error =
    library.error || tasks.error || stats.error || paths.error || full.error;
  if (
    error ||
    !courses ||
    !stats.data ||
    !tasks.data ||
    !paths.data ||
    (current?.count && !full.data)
  )
    return <DashboardSkeleton error={error} />;
  const a = stats.data;
  const todayDate = studyToday();
  const today = tasks.data.filter((t) => t.date === todayDate).sort(compareTasks);
  const overdue = tasks.data.filter(
    (t) => t.date && t.date < todayDate && !t.done,
  ).length;
  const activeCount = courses.filter((c) => !c.archived).length;
  const firstName = user.name.split(" ")[0] || user.name;

  const week = calendarDates(7, new Date(Date.now() - 6 * 86400000));
  const peak = Math.max(60, ...week.map((d) => a.days[d] || 0));
  const steps = [
    ["Add a course", !!current, "/courses"],
    ["Schedule a study task", !!tasks.data.length, "/planner"],
    [
      "Study your first lesson",
      !!current?.accessed,
      current?.count ? "/courses/" + current.id + "/learn/current" : "/courses",
    ],
  ] as const;
  const doneSteps = steps.filter((s) => s[1]).length;
  const checklist = !hidden && steps.some(([, done]) => !done) && (
    <section className="checklist">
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
          <Link className={`row checklist-item${done ? " is-done" : ""}`} key={text} to={url}>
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

  const summaryBits = [
    today.length > 0 && `${today.length} task${today.length === 1 ? "" : "s"} today`,
    a.due_cards > 0 && `${a.due_cards} card${a.due_cards === 1 ? "" : "s"} due`,
  ].filter((bit): bit is string => Boolean(bit));

  return (
    <>
      <header className="desk-header">
        <div className="desk-header-copy">
          <div className="desk-date">
            <span>{formatDisplayDate(todayDate)}</span>
            {summaryBits.map((bit) => (
              <span key={bit} className="desk-date-sep">
                {bit}
              </span>
            ))}
          </div>
          <h1 className="desk-greeting">
            Welcome{current?.accessed ? " back" : ""}, {firstName}
          </h1>
        </div>
        {a.due_cards > 0 && (
          <Link className="desk-cmd-btn" to="/revision?mode=due">
            <Layers aria-hidden="true" />
            Review {a.due_cards} {a.due_cards === 1 ? "card" : "cards"}
          </Link>
        )}
      </header>
      <div className="desk">
        <div className="desk-column">
          <SpotlightCard
            as="section"
            className={`study-next${current ? "" : " is-empty"}`}
          >
            {current ? (
              <>
                <CourseCover course={current} className="desk-cover" />
                <div className="stack study-next-body">
                  <div className="study-next-meta">
                    <Link
                      className="study-next-course truncate"
                      to={"/courses/" + current.id}
                    >
                      {current.title}
                    </Link>
                    {module && (
                      <span className="study-next-module truncate">
                        {module.title}
                      </span>
                    )}
                  </div>
                  <h2 className="study-next-title" title={lesson?.title}>
                    {lesson?.title || "Add your first lesson"}
                  </h2>
                  <div className="study-next-progress">
                    <Meter done={current.done} total={current.total} />
                    <div className="study-next-stats">
                      <span className="desk-mono-meta tabular">
                        {current.done} / {current.total} lessons
                      </span>
                      {current.remaining ? (
                        <span className="desk-mono-meta tabular">
                          {mins(current.remaining)} left
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="study-next-actions row wrap !gap-2">
                    <Link
                      className="home-hero-cta"
                      to={
                        "/courses/" +
                        current.id +
                        (lesson ? "/learn/" + lesson.id : "/build")
                      }
                    >
                      <span className="home-cta-swatch" aria-hidden="true" />
                      <span className="home-hero-cta-label">
                        {lesson
                          ? current.accessed
                            ? "Resume lesson"
                            : "Start learning"
                          : "Edit curriculum"}
                      </span>
                      <ArrowRight
                        className="home-hero-cta-arrow"
                        aria-hidden="true"
                      />
                    </Link>
                    {activeCourses.length > 1 && (
                      <select
                        aria-label="Change focus course"
                        className="text-xs rounded-md border border-[var(--line)] bg-[var(--surface)] px-2.5 py-2 text-[var(--text-secondary)] max-w-[180px]"
                        value={current.id}
                        onChange={(e) => setFocusCourseId(e.target.value)}
                      >
                        {activeCourses.map((c) => (
                          <option key={c.id} value={c.id}>
                            Focus: {c.title}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="stack study-next-body study-next-empty">
                <span className="desk-mono-meta">YOUR STUDY SPACE</span>
                <h2 className="study-next-empty-title">
                  What would you like to learn?
                </h2>
                <p className="study-next-empty-copy">
                  Turn a playlist into a structured course or build your own curriculum.
                </p>
                <div className="row wrap !gap-3 items-center">
                  <Link className="home-hero-cta" to="/courses/import">
                    <span className="home-cta-swatch" aria-hidden="true" />
                    <span className="home-hero-cta-label">Import course</span>
                    <ArrowRight
                      className="home-hero-cta-arrow"
                      aria-hidden="true"
                    />
                  </Link>
                  <Button variant="secondary" onClick={() => open("course")}>
                    <Plus />
                    Create course
                  </Button>
                </div>
                <Link className="study-next-template-link" to="/paths">
                  {path?.title || "Explore learning path templates"}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </div>
            )}
          </SpotlightCard>
          <section className="desk-quick-study" aria-label="Quick Study">
            <div className="desk-quick-copy">
              <strong>Focus session</strong>
              <span>From your study plan</span>
            </div>
            <div className="desk-quick-segment" role="group" aria-label="Session duration">
              {[15, 30, 60].map((m) => (
                <Link
                  key={m}
                  className="desk-quick-pill tabular"
                  to={`/quick-study?minutes=${m}`}
                >
                  {formatDurationMinutes(m)}
                </Link>
              ))}
              <Link className="desk-quick-pill is-custom" to="/quick-study">
                Custom
              </Link>
            </div>
          </section>
          {!current && checklist}
          {current && (
            <section className="stack desk-active-courses">
              <div className="desk-section-head">
                <div className="row !gap-2">
                  <h2>Active courses</h2>
                  <span className="desk-mono-count tabular">{activeCount}</span>
                </div>
                <Link className="desk-section-link" to="/courses">
                  View all
                </Link>
              </div>
              <Courses items={courses.slice(0, 4)} />
              {path && (
                <Link className="desk-path-row row" to="/paths">
                  <BookOpen aria-hidden="true" />
                  <span className="grow truncate">{path.title}</span>
                  <ArrowRight className="desk-row-arrow" aria-hidden="true" />
                </Link>
              )}
            </section>
          )}
        </div>
        <div className="desk-column">
          {(current || today.length > 0 || overdue > 0 || a.total_cards > 0) && (
            <section className="agenda stack">
              <div className="desk-section-head">
                <div className="row !gap-2">
                  <h2>Today</h2>
                  {overdue > 0 && (
                    <Link className="desk-overdue-pill tabular" to="/planner">
                      {overdue} overdue
                    </Link>
                  )}
                </div>
                <Link className="desk-section-link" to="/planner">
                  Planner
                </Link>
              </div>
              {today.length ? (
                <Tasks items={today} compact />
              ) : (
                <Link to="/planner" className="desk-empty-action row">
                  <Plus aria-hidden="true" />
                  <span>Plan a study block</span>
                </Link>
              )}
              <Link className="desk-revision-row row" to="/revision">
                <Layers aria-hidden="true" />
                <strong className="grow">Revision</strong>
                <span className="desk-mono-meta tabular row !gap-1.5">
                  {a.due_cards > 0 && (
                    <span className="desk-due-dot" aria-hidden="true" />
                  )}
                  {a.due_cards
                    ? a.due_cards + " due"
                    : a.next_review
                      ? "Next " + a.next_review
                      : "Create a deck"}
                </span>
              </Link>
            </section>
          )}
          {(current || a.sessions > 0) && (
            <section className="stack desk-weekly">
              <div className="desk-section-head">
                <div className="stack !gap-0.5 min-w-0">
                  <h2>Last 7 days</h2>
                  <span className="desk-mono-meta tabular">
                    {a.weekly_seconds
                      ? mins(a.weekly_seconds) +
                        " · " +
                        formatDays(a.streak_days) +
                        " streak"
                      : "No time logged yet"}
                  </span>
                </div>
                <Link className="desk-section-link" to="/analytics">
                  Details
                </Link>
              </div>
              <Link
                to="/analytics"
                className="week-plot"
                aria-label={"Study activity, " + mins(a.weekly_seconds)}
              >
                {week.map((d, idx) => {
                  const secs = a.days[d] || 0;
                  return (
                    <div key={d} title={d + " · " + mins(secs)}>
                      <motion.i
                        className={secs > 0 ? "" : "is-empty"}
                        initial={{ scaleY: 0 }}
                        animate={{ scaleY: 1 }}
                        transition={{
                          duration: 0.36,
                          delay: idx * 0.03,
                          ease: EASE_CURRIO,
                        }}
                        style={{
                          height: secs > 0 ? Math.max(8, (76 * secs) / peak) : 4,
                          transformOrigin: "bottom",
                        }}
                      />
                      <small className="week-plot-label">
                        {new Date(d + "T12:00").toLocaleDateString(undefined, {
                          weekday: "short",
                        })}
                      </small>
                    </div>
                  );
                })}
              </Link>
              {!a.weekly_seconds && (
                <small className="desk-weekly-hint">
                  Use the lesson timer or log a session in Analytics.
                </small>
              )}
              {checklist && current && checklist}
            </section>
          )}
        </div>
        {(!current ||
          a.recent_notes.length > 0 ||
          a.recent_bookmarks.length > 0) && (
          <section className="desk-tools">
            {!current && (
              <>
                <Link className="desk-tool-shortcut row" to="/practice">
                  <BookOpen aria-hidden="true" />
                  <span>Practice problems</span>
                </Link>
                <Link className="desk-tool-shortcut row" to="/revision">
                  <Layers aria-hidden="true" />
                  <span>Review flashcards</span>
                </Link>
              </>
            )}
            <div className="desk-tool-group">
              <Link className="desk-tool-head row" to="/notes">
                <FileText aria-hidden="true" />
                <span>{current ? "Recent notes" : "Write notes"}</span>
              </Link>
              <ListStack
                items={a.recent_notes}
                collapsedCount={2}
                getKey={(n) => n.id}
                expandLabel={(count) => `Show ${count} more note${count === 1 ? "" : "s"}`}
                collapseLabel="Hide extra notes"
                renderItem={(n) => (
                  <Link
                    className="desk-tool-item block truncate"
                    to={"/notes?note=" + n.id}
                  >
                    {n.title}
                  </Link>
                )}
              />
            </div>
            {!!a.recent_bookmarks.length && (
              <div className="desk-tool-group">
                <Link className="desk-tool-head row" to="/bookmarks">
                  <Bookmark aria-hidden="true" />
                  <span>Bookmarks</span>
                </Link>
                <ListStack
                  items={a.recent_bookmarks}
                  collapsedCount={2}
                  getKey={(b) => b.id}
                  expandLabel={(count) => `Show ${count} more bookmark${count === 1 ? "" : "s"}`}
                  collapseLabel="Hide extra bookmarks"
                  renderItem={(b) => (
                    <Link
                      className="desk-tool-item block truncate"
                      to={"/courses/" + b.course_id + "/learn/" + b.lesson_id}
                    >
                      {b.title}
                    </Link>
                  )}
                />
              </div>
            )}
          </section>
        )}
      </div>
      <section className="kpi-strip" aria-label="Study pulse">
        <Link to="/analytics" className="kpi-cell">
          <span className="kpi-label">Current streak</span>
          <strong className="tabular">
            <SlidingNumber value={a.streak_days} />{" "}
            <span className="kpi-unit">
              {a.streak_days === 1 ? "day" : "days"}
            </span>
          </strong>
        </Link>
        <Link to="/analytics" className="kpi-cell">
          <span className="kpi-label">Last 7 days</span>
          <strong className="tabular">
            {a.weekly_seconds ? mins(a.weekly_seconds) : "0 min"}
          </strong>
        </Link>
        <Link to="/revision" className="kpi-cell">
          <span className="kpi-label row !gap-1.5">
            {a.due_cards > 0 && (
              <span className="desk-due-dot" aria-hidden="true" />
            )}
            Flashcards due
          </span>
          <strong className="tabular">
            <SlidingNumber value={a.due_cards} />
          </strong>
        </Link>
        <Link to="/courses" className="kpi-cell">
          <span className="kpi-label">Active courses</span>
          <strong className="tabular">
            <SlidingNumber value={activeCount} />
          </strong>
        </Link>
      </section>
    </>
  );
}
