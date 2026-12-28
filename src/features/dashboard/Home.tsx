import { Link } from "react-router-dom";
import {
  BookOpen,
  Bookmark,
  CheckCircle2,
  Circle,
  FileText,
  Layers,
  ListVideo,
  Play,
  Plus,
  X,
} from "lucide-react";
import { useState } from "react";
import { useAuth, useData } from "../../services/api";
import { open } from "../../stores/dialog";
import { Button } from "../../components/ui/button";
import { mins, Icon } from "../../components/ui/common";
import { DashboardSkeleton } from "../../components/ui/Skeletons";
import {
  latest,
  type AnalyticsData,
  type Full,
  type Path,
  type Summary,
} from "../../types";
import { Courses, CourseCover, Meter } from "../courses/List";
import { Tasks, day, dates, type Task } from "../planner/Planner";
import { compareTasks } from "../../lib/studySchedule";

export default function Home() {
  const user = useAuth((s) => s.user)!;
  const library = useData<Summary[]>("courses");
  const courses = library.data;
  const current =
    courses?.find((c) => c.lastLessonId) ??
    courses?.find((c) => c.count) ??
    courses?.[0];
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
  const today = tasks.data.filter((t) => t.date === day()).sort(compareTasks);
  const overdue = tasks.data.filter(
    (t) => t.date && t.date < day() && !t.done,
  ).length;

  const week = dates(7, new Date(Date.now() - 6 * 86400000));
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
  const checklist = !hidden && steps.some(([, done]) => !done) && (
    <section className="checklist">
      <div className="row">
        <h3 className="grow">Getting started</h3>
        <small>{steps.filter((s) => s[1]).length} of 3</small>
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
      {steps.map(([text, done, url]) => (
        <Link className="row" key={text} to={url}>
          {done ? (
            <CheckCircle2 aria-label="Done" />
          ) : (
            <Circle aria-label="Pending" />
          )}
          {text}
        </Link>
      ))}
    </section>
  );
  return (
    <>
      <header>
        <small>
          {new Date().toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </small>
        <h1>
          Welcome{current?.accessed ? " back" : ""}, {user.name.split(" ")[0]}
        </h1>
      </header>
      <div className="desk">
        <div className="desk-column">
          <section className="study-next">
            {current ? (
              <>
                <CourseCover course={current} className="desk-cover" />
                <div className="stack">
                  <Link className="link text-sm" to={"/courses/" + current.id}>
                    {current.title}
                  </Link>
                  <div>
                    {module && <small>{module.title}</small>}
                    <h2 title={lesson?.title}>
                      {lesson?.title || "Add your first lesson"}
                    </h2>
                  </div>
                  <Meter done={current.done} total={current.total} />
                  <div className="row wrap">
                    <Button asChild>
                      <Link
                        to={
                          "/courses/" +
                          current.id +
                          (lesson ? "/learn/" + lesson.id : "/build")
                        }
                      >
                        <Play />
                        {lesson
                          ? current.accessed
                            ? "Resume lesson"
                            : "Start learning"
                          : "Edit curriculum"}
                      </Link>
                    </Button>
                    <small>
                      {current.remaining
                        ? mins(current.remaining) + " left"
                        : current.count
                          ? current.done + " of " + current.total + " complete"
                          : ""}
                    </small>
                  </div>
                </div>
              </>
            ) : (
              <div className="stack">
                <h2>What would you like to learn?</h2>
                <p>Turn a playlist into a course or build your own curriculum.</p>
                <div className="row wrap">
                  <Button asChild>
                    <Link to="/courses/import">
                      <ListVideo />
                      Import course
                    </Link>
                  </Button>
                  <Button variant="secondary" onClick={() => open("course")}>
                    <Plus />
                    Create course
                  </Button>
                </div>
                <Link className="link text-sm" to="/paths">
                  {path?.title || "Explore learning path templates"}
                </Link>
              </div>
            )}
          </section>
          {!current && checklist}
          {current && (
            <section className="stack">
              <div className="row">
                <h2 className="grow">Active courses</h2>
                <Link className="link" to="/courses">
                  View all
                </Link>
              </div>
              <Courses items={courses.slice(0, 4)} />
              {path && (
                <Link className="line row" to="/paths">
                  <BookOpen />
                  {path.title}
                </Link>
              )}
            </section>
          )}
        </div>
        <div className="desk-column">
          {(current || today.length > 0 || overdue > 0 || a.total_cards > 0) && (
            <section className="agenda stack">
              <div className="row">
                <h2 className="grow">Today</h2>
                <Link className="link" to="/planner">
                  Planner
                </Link>
              </div>
              {today.length ? (
                <Tasks items={today} compact />
              ) : (
                <Link to="/planner" className="row">
                  <Plus />
                  Plan a study block
                </Link>
              )}
              {!!overdue && (
                <Link className="amber" to="/planner">
                  {overdue} overdue
                </Link>
              )}
              <Link className="line row" to="/revision">
                <Layers />
                <strong>Revision</strong>
                <span className="grow" />
                <small>
                  {a.due_cards
                    ? a.due_cards + " due"
                    : a.next_review
                      ? "Next " + a.next_review
                      : "Create a deck"}
                </small>
              </Link>
            </section>
          )}
          {(current || a.sessions > 0) && (
            <section className="stack">
              <h2>Last seven days</h2>
              <Link
                to="/analytics"
                className="week-plot"
                aria-label={"Study activity, " + mins(a.weekly_seconds)}
              >
                {week.map((d) => (
                  <div key={d} title={d + " · " + mins(a.days[d] || 0)}>
                    <i
                      style={{
                        height: Math.max(2, (76 * (a.days[d] || 0)) / peak),
                      }}
                    />
                    <small>
                      {new Date(d + "T12:00").toLocaleDateString(undefined, {
                        weekday: "short",
                      })}
                    </small>
                  </div>
                ))}
              </Link>
              <small>
                {a.weekly_seconds
                  ? mins(a.weekly_seconds) +
                    " studied · " +
                    a.streak_days +
                    " day streak"
                  : "Log study time in Analytics or use the lesson timer."}
              </small>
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
                <Link className="row" to="/practice">
                  <BookOpen />
                  Practice problems
                </Link>
                <Link className="row" to="/revision">
                  <Layers />
                  Review flashcards
                </Link>
              </>
            )}
            <div>
              <Link className="row" to="/notes">
                <FileText />
                {current ? "Recent notes" : "Write notes"}
              </Link>
              {a.recent_notes.map((n) => (
                <Link
                  className="line block truncate"
                  key={n.id}
                  to={"/notes?note=" + n.id}
                >
                  {n.title}
                </Link>
              ))}
            </div>
            {!!a.recent_bookmarks.length && (
              <div>
                <Link className="row" to="/bookmarks">
                  <Bookmark />
                  Bookmarks
                </Link>
                {a.recent_bookmarks.map((b) => (
                  <Link
                    key={b.id}
                    className="line block truncate"
                    to={"/courses/" + b.course_id + "/learn/" + b.lesson_id}
                  >
                    {b.title}
                  </Link>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}
