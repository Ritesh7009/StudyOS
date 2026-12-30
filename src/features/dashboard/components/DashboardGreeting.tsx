import { Link } from "react-router-dom";
import type { Prefs } from "../../../lib/preferences";
import { formatDisplayDate, studyHour } from "../../../lib/date";
import { formatDays } from "../../../lib/format";

function timeOfDaySalutation(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  if (hour >= 17 && hour < 22) return "Good evening";
  return "Late session";
}

export function DashboardGreeting({
  firstName,
  hasAccessed,
  todayDate,
  prefs,
  todaySeconds,
  streakDays,
  todayTaskCount,
  dueCards,
}: {
  firstName: string;
  hasAccessed: boolean;
  todayDate: string;
  prefs?: Prefs;
  todaySeconds: number;
  streakDays: number;
  todayTaskCount: number;
  dueCards: number;
}) {
  const salutation = timeOfDaySalutation(studyHour(prefs?.timezone));
  const summaryBits = [
    formatDisplayDate(todayDate, prefs?.timezone),
    streakDays > 0 ? `${formatDays(streakDays)} streak` : "",
    todayTaskCount > 0
      ? `${todayTaskCount} task${todayTaskCount === 1 ? "" : "s"} today`
      : "",
    dueCards > 0 ? `${dueCards} card${dueCards === 1 ? "" : "s"} due` : "",
  ].filter(Boolean);

  const todayMinutes = Math.floor(Math.max(0, todaySeconds) / 60);
  const dailyGoal = prefs?.daily && prefs.daily > 0 ? prefs.daily : 0;

  return (
    <header className="db-header">
      <div className="db-header-copy">
        <div className="db-meta-line">
          <span className="db-salutation">{salutation}</span>
          {summaryBits.map((bit) => (
            <span key={bit} className="db-meta-sep">
              {bit}
            </span>
          ))}
        </div>
        <h1 className="db-greeting">
          Welcome{hasAccessed ? " back" : ""}, {firstName}.
        </h1>
      </div>

      {dailyGoal > 0 && (
        <Link
          className="db-daily-goal"
          to="/planner"
          aria-label={`Daily study goal: ${todayMinutes} of ${dailyGoal} minutes completed`}
        >
          <div className="db-daily-goal-row">
            <span className="db-daily-goal-label">Daily goal</span>
            <strong className="tabular">
              {todayMinutes} / {dailyGoal} min
            </strong>
          </div>
          <progress
            className="db-daily-progress"
            aria-label="Daily study goal"
            max={dailyGoal}
            value={Math.min(dailyGoal, todayMinutes)}
          />
        </Link>
      )}
    </header>
  );
}
