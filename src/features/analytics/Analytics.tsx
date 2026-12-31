import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  CartesianGrid,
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
import { FluidTabs, NumberFlow } from "../../components/ui/flagship";
import ConsistencyHeatmap from "../../components/ui/ConsistencyHeatmap";
import { calendarDates, shiftCalendarDate } from "../../lib/date";
import { formatCalendarDate as day } from "../../lib/date";
import { formatDays, formatDurationMinutes, pluralize } from "../../lib/format";
import type { AnalyticsData, Summary, Item } from "../../types";
import { Courses } from "../courses/List";

export function Activity({ compact = false }: { compact?: boolean }) {
  const { data, error } = useData<AnalyticsData>("analytics");
  const [n, setN] = useState(7);
  if (!data) return <AnalyticsSkeleton error={error} />;

  const chart = calendarDates(n, shiftCalendarDate(day(),1-n)).map((d) => ({
    date: d.slice(5),
    actual: Math.round((data.days[d] || 0) / 60),
    planned: data.planned_days?.[d] || 0,
  }));

  const hasChartData = chart.some((x) => x.actual > 0 || x.planned > 0);
  const totalActualMin = chart.reduce((sum, x) => sum + x.actual, 0);
  const totalPlannedMin = chart.reduce((sum, x) => sum + x.planned, 0);
  const activeDaysInRange = chart.filter((x) => x.actual > 0).length;

  return (
    <section className="stack">
      <div className="row wrap">
        <div className="grow stack !gap-0.5">
          <small>How much did I study?</small>
          <h2>Learning activity</h2>
        </div>
        <FluidTabs
          ariaLabel="Activity range"
          layoutId="analytics-range-pill"
          value={String(n) as "7" | "30"}
          onChange={(v) => setN(Number(v))}
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
          ]}
        />
      </div>
      <p className="text-sm tabular">
        {pluralize(data.sessions, "session")} · {pluralize(data.lessons, "completed lesson")} ·{" "}
        {data.practice}/{data.practice_total} practice done
      </p>
      <p className="text-xs muted tabular" aria-live="polite">
        Past {n} days: {formatDurationMinutes(totalActualMin)} studied across {formatDays(activeDaysInRange)} vs. {formatDurationMinutes(totalPlannedMin)} planned.
      </p>

      {hasChartData && <details className="study-breakdown">
        <summary>Daily breakdown · {totalPlannedMin ? Math.round(totalActualMin*100/totalPlannedMin)+"% of planned time" : "No time planned"}</summary>
        <table><caption>Study time in minutes</caption>
          <thead><tr><th>Date</th><th>Recorded</th><th>Planned</th><th>Difference</th></tr></thead>
          <tbody>{chart.map(row=><tr key={row.date}><th scope="row">{row.date}</th><td>{row.actual}</td><td>{row.planned}</td><td>{row.actual-row.planned}</td></tr>)}</tbody>
        </table>
      </details>}
      {hasChartData ? (
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} barGap={4}>
              <CartesianGrid
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.55}
              />
              <XAxis
                dataKey="date"
                fontSize={11}
                tickLine={false}
                axisLine={{ stroke: "var(--line)" }}
                tick={{ fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
              />
              <YAxis
                width={38}
                fontSize={11}
                unit="m"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--muted)", fontFamily: "var(--font-mono)" }}
              />
              <Tooltip
                cursor={{
                  fill: "color-mix(in srgb, var(--primary) 6%, transparent)",
                  radius: 4,
                }}
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-sm)",
                  boxShadow: "var(--shadow-md)",
                  fontSize: "12px",
                  fontFamily: "var(--font-mono)",
                  color: "var(--text)",
                }}
                labelStyle={{ color: "var(--muted)", marginBottom: 4 }}
              />
              <Legend wrapperStyle={{ fontSize: "12px", paddingTop: 6 }} />
              <Bar
                name="Actual (min)"
                dataKey="actual"
                fill="var(--brand-accent)"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
              <Bar
                name="Planned (min)"
                dataKey="planned"
                fill="var(--edge)"
                radius={[4, 4, 0, 0]}
                maxBarSize={28}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="ghost-chart" role="status">
          <div className="ghost-chart-bars" aria-hidden="true">
            {[28, 52, 36, 74, 48, 62, 42].map((pct, i) => (
              <span key={i} style={{ height: pct + "%" }} />
            ))}
          </div>
          <div className="ghost-chart-overlay">
            <strong className="text-sm text-[var(--text)]">
              No study minutes logged yet
            </strong>
            <p className="text-xs max-w-[38ch]">
              Record a quick session or use the lesson timer to see actual vs.
              planned study time here.
            </p>
            <Link to="/analytics#log-session" className="link text-xs font-medium mt-1">
              Log your first session
            </Link>
          </div>
        </div>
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
              const weekDates = calendarDates(7,shiftCalendarDate(day(),-6));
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
                      <NumberFlow
                        value={data.streak_days}
                        suffix={data.streak_days === 1 ? " day" : " days"}
                      />
                    </strong>
                  </div>
                  <div className="line row">
                    <span className="grow text-xs">Longest streak</span>
                    <strong className="text-xs tabular">
                      <NumberFlow
                        value={data.longest_streak}
                        suffix={data.longest_streak === 1 ? " day" : " days"}
                      />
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
  const [logMinutes, setLogMinutes] = useState("");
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
          <small className="tabular">{pluralize(data.sessions, "logged session")}</small>
        </div>
        <div className="kpi-cell">
          <small>Planned (upcoming)</small>
          <strong className="tabular">{formatDurationMinutes(data.planned_total_minutes)}</strong>
          <small>Open study tasks in your plan</small>
        </div>
        <div className="kpi-cell">
          <small>Estimated remaining</small>
          <strong className="tabular">
            {mins(data.estimated_remaining_seconds)}
          </strong>
          <small>Required lessons left in active courses</small>
        </div>
        <div className="kpi-cell">
          <small>Current streak</small>
          <strong className="tabular">{formatDays(data.streak_days)}</strong>
          <small className="tabular">Longest · {formatDays(data.longest_streak)}</small>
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
                setLogMinutes("");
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
            <div className="stack !gap-2">
              <label>
                Minutes studied
                <input
                  name="minutes"
                  required
                  type="number"
                  min="1"
                  max="1440"
                  placeholder="30"
                  value={logMinutes}
                  onChange={(e) => setLogMinutes(e.target.value)}
                />
              </label>
              <div className="quick-dur-chips" role="group" aria-label="Quick duration presets">
                {[15, 30, 45, 60].map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={logMinutes === String(m)}
                    onClick={() => setLogMinutes(String(m))}
                  >
                    +{formatDurationMinutes(m)}
                  </button>
                ))}
              </div>
            </div>
            <Button>Record session</Button>
          </form>

          <section className="card stack">
            <div className="stack !gap-0.5">
              <small className="uppercase tracking-wider">
                What needs review?
              </small>
              <h3>Revision &amp; mastery</h3>
            </div>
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
              {pluralize(data.reviews_total, "total review")} · {pluralize(data.objective_attempts, "graded attempt")}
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

      {((data.course_time?.length || 0) > 0 ||
        (data.unattributed_seconds || 0) > 0) &&
        (() => {
          const courseRows = data.course_time || [];
          const unattributed = data.unattributed_seconds || 0;
          const totalSeconds =
            courseRows.reduce((sum, c) => sum + c.seconds, 0) + unattributed;
          return (
            <section className="card stack">
              <div className="stack !gap-0.5">
                <small className="uppercase tracking-wider">
                  Recorded time distribution
                </small>
                <h2>Time by course</h2>
              </div>
              <div className="stack">
                {courseRows.map((c) => {
                  const pct =
                    totalSeconds > 0
                      ? Math.round((c.seconds * 100) / totalSeconds)
                      : 0;
                  return (
                    <div key={c.course_id} className="stack !gap-1">
                      <div className="row text-sm wrap !gap-2">
                        <span className="grow font-medium truncate">
                          {c.title}
                          {c.archived ? " (Archived)" : ""}
                        </span>
                        <span className="tabular">
                          {mins(c.seconds)} ({pct}%)
                        </span>
                      </div>
                      <progress value={c.seconds} max={Math.max(1, totalSeconds)} className="w-full" />
                    </div>
                  );
                })}
                {unattributed > 0 && (
                  <div className="stack !gap-1">
                    <div className="row text-sm wrap !gap-2">
                      <span className="grow font-medium muted">Unassigned</span>
                      <span className="tabular">
                        {mins(unattributed)} (
                        {totalSeconds > 0
                          ? Math.round((unattributed * 100) / totalSeconds)
                          : 0}
                        %)
                      </span>
                    </div>
                    <progress value={unattributed} max={Math.max(1, totalSeconds)} className="w-full" />
                    <small className="muted">
                      Study sessions logged without a linked course or lesson.
                    </small>
                  </div>
                )}
              </div>
            </section>
          );
        })()}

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
          <div className="stack !gap-0.5">
            <small className="uppercase tracking-wider">
              What needs review?
            </small>
            <h2>Lessons needing attention</h2>
          </div>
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
                    dl.note_count > 0 && pluralize(dl.note_count, "note"),
                    dl.failed_attempts > 0 &&
                      pluralize(dl.failed_attempts, "missed attempt"),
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
          <div className="grow stack !gap-0.5">
            <small className="uppercase tracking-wider">
              Which courses did I work on?
            </small>
            <h2>Course completion</h2>
          </div>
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
              <Link to="/courses/import" className="link text-sm">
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
