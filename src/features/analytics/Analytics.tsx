import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import { Trash2 } from "lucide-react";
import { useData, save, remove } from "../../services/api";
import { mins, values, Icon } from "../../components/ui/common";
import { AnalyticsSkeleton } from "../../components/ui/Skeletons";
import { Button } from "../../components/ui/button";
import ConsistencyHeatmap from "../../components/ui/ConsistencyHeatmap";
import { day, dates } from "../planner/Planner";
import type { AnalyticsData, Summary, Item } from "../../types";
import { Courses } from "../courses/List";

export function Activity({ compact = false }: { compact?: boolean }) {
  const { data, error } = useData<AnalyticsData>("analytics");
  const [n, setN] = useState(7);
  if (!data) return <AnalyticsSkeleton error={error} />;

  const start = new Date();
  start.setDate(start.getDate() - n + 1);
  const chart = dates(n, start).map((d) => ({
    date: d.slice(5),
    actual: Math.round((data.days[d] || 0) / 60),
    planned: data.planned_days?.[d] || 0,
  }));

  const hasChartData = chart.some((x) => x.actual > 0 || x.planned > 0);

  return (
    <section className="stack">
      <div className="row wrap">
        <h2 className="grow">Learning activity</h2>
        <button className="link text-sm" onClick={() => setN(n === 7 ? 30 : 7)}>
          Last {n} days ▾
        </button>
      </div>
      <p className="text-sm tabular">
        {data.sessions} sessions · {data.lessons} completed lessons ·{" "}
        {data.practice}/{data.practice_total} practice done
      </p>

      {hasChartData ? (
        <div className="h-52">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}>
              <XAxis
                dataKey="date"
                fontSize={11}
                stroke="var(--line)"
                tick={{ fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
              />
              <YAxis
                width={38}
                fontSize={11}
                unit="m"
                stroke="var(--line)"
                tick={{ fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
              />
              <Tooltip
                cursor={{
                  fill: "color-mix(in srgb, var(--text) 4%, transparent)",
                }}
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--edge)",
                  borderRadius: "var(--radius-sm)",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono)",
                  color: "var(--text)",
                }}
              />
              <Legend wrapperStyle={{ fontSize: "12px" }} />
              <Bar
                name="Actual (min)"
                dataKey="actual"
                fill="var(--accent)"
                radius={[3, 3, 0, 0]}
              />
              <Bar
                name="Planned (min)"
                dataKey="planned"
                fill="var(--line)"
                radius={[3, 3, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="text-sm">
          No recorded or planned study minutes in this range.{" "}
          <Link to="/analytics#log-session" className="link">
            Log study time
          </Link>
        </p>
      )}

      {!compact && (
        <>
          <h3>Consistency · Last 12 weeks</h3>
          {!Object.values(data.days).some(Boolean) && (
            <p>Log your first session to start tracking study days.</p>
          )}
          <div className="heatmap-layout">
            <ConsistencyHeatmap days={data.days} weeksCount={12} />
            {(() => {
              const wStart = new Date();
              wStart.setDate(wStart.getDate() - 6);
              const weekDates = dates(7, wStart);
              const weekSeconds = weekDates.reduce(
                (s, d) => s + (data.days[d] || 0),
                0,
              );
              const activeWeekDays = weekDates.filter(
                (d) => (data.days[d] || 0) > 0,
              ).length;
              const bestEntry = Object.entries(data.days).sort(
                (a, b) => b[1] - a[1],
              )[0];
              const bestSec = bestEntry?.[1] || 0;
              return (
                <div className="heatmap-summary card stack">
                  <small className="uppercase tracking-wider">
                    Last seven days
                  </small>
                  <div className="summary-stat">
                    <strong className="tabular">{mins(weekSeconds)}</strong>
                    <small>{activeWeekDays} of 7 days active</small>
                  </div>
                  <div className="line row">
                    <span className="grow text-xs">Current streak</span>
                    <strong className="text-xs tabular">
                      {data.streak_days}d
                    </strong>
                  </div>
                  <div className="line row">
                    <span className="grow text-xs">Longest streak</span>
                    <strong className="text-xs tabular">
                      {data.longest_streak}d
                    </strong>
                  </div>
                  <div className="line row">
                    <span className="grow text-xs">Best day</span>
                    <strong className="text-xs tabular">
                      {bestSec > 0
                        ? `${mins(bestSec)} (${bestEntry[0].slice(5)})`
                        : "—"}
                    </strong>
                  </div>
                </div>
              );
            })()}
          </div>
        </>
      )}
      {compact && <ConsistencyHeatmap days={data.days} weeksCount={12} />}

      {!compact && !!data.recent.length && (
        <>
          <h3>Recent lessons</h3>
          <div>
            {data.recent.slice(0, 5).map((l) => (
              <Link
                className="line row text-sm"
                key={l.id}
                to={"/courses/" + l.course_id + "/learn/" + l.id}
              >
                <span className="grow truncate">{l.title}</span>
                <small>{l.kind}</small>
              </Link>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default function Analytics() {
  const [shown, setShown] = useState(6);
  const { data, error } = useData<AnalyticsData>("analytics");
  const courses = useData<Summary[]>("courses");
  const sessions =
    useData<(Item & { date: string; seconds: number })[]>("sessions");

  if (!data || !courses.data || !sessions.data)
    return (
      <AnalyticsSkeleton error={error || courses.error || sessions.error} />
    );

  return (
    <>
      <div>
        <h1>Analytics</h1>
        <p className="text-sm">
          Actual recorded study time, planned study minutes, and estimated
          remaining course time are tracked separately.
        </p>
      </div>

      <div className="kpi-strip">
        <div className="kpi-cell">
          <small>Actual study time</small>
          <strong className="tabular">{mins(data.actual_total_seconds)}</strong>
          <small className="tabular">{data.sessions} logged sessions</small>
        </div>
        <div className="kpi-cell">
          <small>Planned (upcoming)</small>
          <strong className="tabular">{data.planned_total_minutes}m</strong>
          <small>From open planner tasks</small>
        </div>
        <div className="kpi-cell">
          <small>Estimated remaining</small>
          <strong className="tabular">
            {mins(data.estimated_remaining_seconds)}
          </strong>
          <small>Incomplete required lessons</small>
        </div>
        <div className="kpi-cell">
          <small>Current streak</small>
          <strong className="tabular">{data.streak_days}d</strong>
          <small className="tabular">Longest · {data.longest_streak}d</small>
        </div>
      </div>

      <div className="columns activity-columns">
        <Activity />
        <div className="stack">
          <form
            id="log-session"
            className="stack card"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = e.currentTarget;
              const d = values(f);
              if (
                await save("sessions", {
                  date: d.date,
                  seconds: Number(d.minutes) * 60,
                })
              ) {
                f.reset();
              }
            }}
          >
            <h3>Log study session</h3>
            <label>
              Date
              <input
                name="date"
                type="date"
                required
                defaultValue={day()}
                max={day()}
              />
            </label>
            <label>
              Minutes studied
              <input name="minutes" required type="number" min="1" max="1440" />
            </label>
            <Button>Record session</Button>
          </form>

          <section className="card stack">
            <h3>Revision &amp; mastery</h3>
            <div className="line row">
              <span className="grow text-sm">Due flashcards</span>
              <strong className="tabular">{data.due_cards}</strong>
            </div>
            <div className="line row">
              <span className="grow text-sm">Review retention</span>
              <strong className="tabular">
                {data.review_retention !== null
                  ? data.review_retention + "%"
                  : "—"}
              </strong>
            </div>
            <div className="line row">
              <span className="grow text-sm">Practice accuracy</span>
              <strong className="tabular">
                {data.practice_accuracy !== null
                  ? data.practice_accuracy + "%"
                  : "—"}
              </strong>
            </div>
            <small className="tabular">
              {data.reviews_total} total reviews · {data.objective_attempts}{" "}
              graded attempts
            </small>
          </section>

          {sessions.data && sessions.data.length > 0 && (
            <section className="card stack">
              <h3>Study sessions</h3>
              {shown < sessions.data.length && (
                <Button
                  variant="secondary"
                  onClick={() => setShown(shown + 30)}
                >
                  Show more sessions
                </Button>
              )}
              <div>
                {sessions.data.slice(0, shown).map((s) => (
                  <div className="line row" key={s.id}>
                    <span className="grow text-sm tabular">
                      {s.date} · {mins(s.seconds)}
                    </span>
                    <Icon
                      title="Remove session"
                      onClick={() =>
                        remove(
                          "sessions/" + s.id,
                          `${s.date} (${mins(s.seconds)})`,
                          {
                            title: "Remove study session?",
                            description:
                              "Deletes this logged study session from your analytics history.",
                            confirmLabel: "Remove session",
                          },
                        )
                      }
                    >
                      <Trash2 />
                    </Icon>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      {data.topic_mastery.length > 0 && (
        <section className="card stack">
          <h2>Topic mastery</h2>
          <div className="stack">
            {data.topic_mastery.map((tm) => (
              <div key={tm.topic} className="stack !gap-1">
                <div className="row text-sm">
                  <span className="grow font-medium">{tm.topic}</span>
                  <span className="tabular">
                    {tm.correct}/{tm.attempts} ({tm.accuracy}%)
                  </span>
                </div>
                <progress value={tm.accuracy} max={100} className="w-full" />
              </div>
            ))}
          </div>
        </section>
      )}

      {data.difficult_lessons.length > 0 && (
        <section className="card stack">
          <h2>Lessons needing attention</h2>
          <div>
            {data.difficult_lessons.map((dl) => (
              <Link
                key={dl.id}
                className="line row wrap text-sm"
                to={"/courses/" + dl.course_id + "/learn/" + dl.id}
              >
                <span className="grow font-medium">{dl.title}</span>
                <small className="tabular">
                  {[
                    dl.bookmarked && "Bookmarked",
                    dl.note_count > 0 && `${dl.note_count} note(s)`,
                    dl.failed_attempts > 0 &&
                      `${dl.failed_attempts} missed attempt(s)`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </Link>
            ))}
          </div>
        </section>
      )}

      {courses.data?.some((c) => c.deadline) && (
        <section className="stack">
          <h2>Upcoming deadlines</h2>
          <div>
            {courses.data
              .filter((c) => c.deadline)
              .map((c) => (
                <div className="line row" key={c.id}>
                  <Link className="grow link text-sm" to={"/courses/" + c.id}>
                    {c.title}
                  </Link>
                  <small className="tabular">{c.deadline}</small>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="stack">
        <div className="row wrap">
          <h2 className="grow">Course completion</h2>
          <Link to="/courses" className="link text-sm">
            Manage courses
          </Link>
        </div>
        {courses.data && courses.data.length === 0 ? (
          <div className="card stack">
            <p className="text-sm">
              No courses yet. Import a YouTube playlist or create a course to
              track completion progress here.
            </p>
            <div className="row">
              <Link to="/import" className="link text-sm">
                Open Import Studio
              </Link>
            </div>
          </div>
        ) : (
          <Courses items={courses.data || []} />
        )}
      </section>
    </>
  );
}
