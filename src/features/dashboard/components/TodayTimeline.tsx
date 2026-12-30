import { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Plus,
} from "lucide-react";
import { save } from "../../../services/api";
import type { Task } from "../../planner/Planner";
import { instant, timeLabel } from "../../../lib/studySchedule";
import { countsTowardStudy } from "../../../lib/workload";
import { formatDurationMinutes } from "../../../lib/format";

function isTaskNow(task: Task, todayDate: string, now: number): boolean {
  if (task.done || task.date !== todayDate || task.startMinute == null || !task.timeZone) {
    return false;
  }
  try {
    const start = instant(task.date, task.startMinute, task.timeZone);
    return now >= start && now < start + task.minutes * 60000;
  } catch {
    return false;
  }
}

export function TodayTimeline({
  tasks,
  overdueCount,
  todayDate,
  timezone,
  now,
}: {
  tasks: Task[];
  overdueCount: number;
  todayDate: string;
  timezone?: string;
  now: number;
}) {
  const [busyId, setBusyId] = useState<string>("");

  const studyTasks = tasks.filter((t) => countsTowardStudy(t.kind));
  const otherTasks = tasks.filter((t) => !countsTowardStudy(t.kind));
  const hasTimed = tasks.some((t) => t.startMinute != null);
  const sharedZone = hasTimed
    ? tasks.find((t) => t.timeZone)?.timeZone || timezone || ""
    : "";

  const toggleDone = async (task: Task) => {
    if (busyId === task.id) return;
    setBusyId(task.id);
    await save("tasks/" + task.id, { done: !task.done }, "PATCH");
    setBusyId("");
  };

  const renderRow = (task: Task) => {
    const active = isTaskNow(task, todayDate, now);
    const label = timeLabel(task);
    const href = task.course_id
      ? `/courses/${task.course_id}${task.lesson_id ? "/learn/" + task.lesson_id : ""}`
      : "/planner";

    return (
      <li
        key={task.id}
        className={`db-timeline-item${task.done ? " is-done" : ""}${active ? " is-now" : ""}`}
      >
        <button
          type="button"
          className="db-timeline-check"
          disabled={busyId === task.id}
          aria-label={task.done ? `Mark "${task.title}" incomplete` : `Mark "${task.title}" done`}
          aria-pressed={task.done}
          onClick={() => void toggleDone(task)}
        >
          {task.done ? (
            <CheckCircle2 aria-hidden="true" />
          ) : active ? (
            <Clock aria-hidden="true" />
          ) : (
            <Circle aria-hidden="true" />
          )}
        </button>

        <div className="db-timeline-content">
          <div className="db-timeline-top">
            <Link to={href} className="db-timeline-title">
              {task.title}
            </Link>
            <span className="db-timeline-duration tabular">
              {formatDurationMinutes(task.minutes)}
            </span>
          </div>
          <div className="db-timeline-meta">
            <span className="db-timeline-state">
              {task.done ? "Completed" : active ? "In progress" : "Upcoming"}
            </span>
            {label && <span className="tabular">{label}</span>}
            <span>{task.kind}</span>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section className="db-section db-today" aria-label="Today's study timeline">
      <div className="desk-section-head">
        <div className="row !gap-2.5 items-baseline">
          <h2>Today</h2>
          {sharedZone && (
            <span className="db-zone-label">{sharedZone.replace(/_/g, " ")}</span>
          )}
        </div>
        <Link className="desk-section-link" to="/planner">
          Planner
        </Link>
      </div>

      {overdueCount > 0 && (
        <Link className="db-overdue-note" to="/planner">
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="grow">
            {overdueCount} overdue {overdueCount === 1 ? "task" : "tasks"} waiting to reschedule
          </span>
          <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        </Link>
      )}

      {tasks.length === 0 ? (
        <Link to="/planner" className="db-empty-plan">
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Plan a study block for today</span>
        </Link>
      ) : (
        <>
          {studyTasks.length > 0 && (
            <ol className="db-timeline">{studyTasks.map(renderRow)}</ol>
          )}

          {otherTasks.length > 0 && (
            <div className="db-other-tasks">
              <span className="db-other-label">Career &amp; personal</span>
              <ol className="db-timeline is-secondary">
                {otherTasks.map(renderRow)}
              </ol>
            </div>
          )}
        </>
      )}
    </section>
  );
}
