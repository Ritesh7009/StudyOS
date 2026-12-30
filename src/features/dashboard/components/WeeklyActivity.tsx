import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "motion/react";
import type { AnalyticsData } from "../../../types";
import { calendarDates, shiftCalendarDate } from "../../../lib/date";
import { formatDays } from "../../../lib/format";
import { mins } from "../../../components/ui/common";
import { SlidingNumber } from "../../../components/ui/effects";
import { EASE_CURRIO } from "../../../components/ui/Motion";

export function WeeklyActivity({
  stats,
  todayDate,
}: {
  stats: AnalyticsData;
  todayDate: string;
}) {
  const prefersReduced = useReducedMotion();
  const week = calendarDates(7, shiftCalendarDate(todayDate, -6));
  const peak = Math.max(60, ...week.map((d) => stats.days[d] || 0));

  const daySummaryText = stats.weekly_seconds
    ? `${mins(stats.weekly_seconds)} recorded in the last 7 days${
        stats.streak_days > 0 ? `, ${formatDays(stats.streak_days)} streak` : ""
      }`
    : "No study time recorded in the last 7 days";

  return (
    <section className="db-section db-activity" aria-label="Study activity">
      <div className="desk-section-head">
        <div className="stack !gap-0.5 min-w-0">
          <h2>Activity</h2>
          <span className="desk-mono-meta tabular">{daySummaryText}</span>
        </div>
        <Link className="desk-section-link" to="/analytics">
          Analytics
        </Link>
      </div>

      <div className="db-activity-metrics" aria-label="Last 7 days and overall totals">
        <Link to="/analytics" className="db-metric">
          <span className="db-metric-label">Last 7 days</span>
          <strong className="tabular">
            {stats.weekly_seconds ? mins(stats.weekly_seconds) : "0 min"}
          </strong>
        </Link>
        <Link to="/analytics" className="db-metric">
          <span className="db-metric-label">Streak</span>
          <strong className="tabular">
            {stats.streak_days > 0 ? formatDays(stats.streak_days) : "0 days"}
          </strong>
        </Link>
        <Link to="/analytics" className="db-metric">
          <span className="db-metric-label">Total lessons completed</span>
          <strong className="tabular">
            <SlidingNumber value={stats.lessons} />
          </strong>
        </Link>
        <Link to="/practice" className="db-metric">
          <span className="db-metric-label">Total practice completed</span>
          <strong className="tabular">
            <SlidingNumber value={stats.practice} />
          </strong>
        </Link>
      </div>

      <Link
        to="/analytics"
        className="week-plot db-week-plot"
        aria-label={`Last 7 days study chart: ${daySummaryText}`}
      >
        {week.map((d, idx) => {
          const secs = stats.days[d] || 0;
          const isToday = d === todayDate;
          return (
            <div
              key={d}
              className={isToday ? "is-today" : undefined}
              title={`${d} · ${mins(secs)}`}
            >
              <motion.i
                className={secs > 0 ? "" : "is-empty"}
                initial={prefersReduced ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  duration: 0.34,
                  delay: idx * 0.025,
                  ease: EASE_CURRIO,
                }}
                style={{
                  height: secs > 0 ? Math.max(8, (68 * secs) / peak) : 4,
                  transformOrigin: "bottom",
                }}
              />
              <small className="week-plot-label">
                {new Date(d + "T12:00:00Z").toLocaleDateString(undefined, {
                  weekday: "short",
                  timeZone: "UTC",
                })}
              </small>
            </div>
          );
        })}
      </Link>

      <div className="db-activity-footnote tabular" aria-label="Overall and future workload">
        <span>
          <strong>Total recorded:</strong>{" "}
          {stats.actual_total_seconds ? mins(stats.actual_total_seconds) : "0 min"}
        </span>
        {stats.planned_total_minutes > 0 && (
          <span>
            <strong>Future scheduled workload:</strong> {mins(stats.planned_total_minutes * 60)}
          </span>
        )}
        {stats.estimated_remaining_seconds > 0 && (
          <span>
            <strong>Estimated remaining coursework:</strong> {mins(stats.estimated_remaining_seconds)}
          </span>
        )}
      </div>

      {!stats.weekly_seconds && (
        <small className="db-activity-hint">
          Start a focus session or lesson timer to track real study time here.
        </small>
      )}
    </section>
  );
}
