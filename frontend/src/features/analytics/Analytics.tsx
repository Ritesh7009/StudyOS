import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart,
  Bar,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import { useData, save, remove } from "../../services/api";
import { Loading, mins, values, Icon } from "../../components/ui/common";
import { Trash2 } from "lucide-react";
import { Button } from "../../components/ui/button";
import { day, dates, type Task } from "../planner/Planner";
import type { Lesson, Summary, Item } from "../../types";
import { Courses } from "../courses/List";
export type Stats = {
  sessions: number;
  lessons: number;
  practice: number;
  days: Record<string, number>;
  recent: (Lesson & { course_id: string })[];
};
export function Activity({ compact = false }: { compact?: boolean }) {
  const { data, error } = useData<Stats>("analytics"),
    [n, set] = useState(7);
  const start = new Date();
  start.setDate(start.getDate() - n + 1);
  const chart = dates(n, start).map((d) => ({
    date: d.slice(5),
    minutes: Math.round((data?.days[d] || 0) / 60),
  }));
  if (!data) return <Loading error={error} />;
  return (
    <section className="stack">
      <div className="row wrap">
        <h2 className="grow">Learning activity</h2>
        <button className="link" onClick={() => set(n === 7 ? 30 : 7)}>
          Last {n} days ▾
        </button>
      </div>
      <p>
        {data.sessions} sessions · {data.lessons} completed lessons ·{" "}
        {data.practice} practice tasks done
      </p>
      {data.sessions ? (
        <div className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}>
              <XAxis dataKey="date" fontSize={11} />
              <YAxis width={30} fontSize={11} />
              <Tooltip
                contentStyle={{
                  background: "var(--surface)",
                  border: "1px solid var(--edge)",
                }}
              />
              <Bar
                dataKey="minutes"
                fill="var(--accent)"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p>
          No recorded sessions.{" "}
          <Link to="/analytics" className="link">
            Log study time
          </Link>
        </p>
      )}
      <h3>Study consistency · Last 12 weeks</h3>
      <div className="heat">
        {dates(84, new Date(Date.now() - 83 * 86400000)).map((d) => (
          <span
            key={d}
            title={d + " · " + mins(data.days[d] || 0)}
            style={{
              background: data.days[d] ? "var(--accent)" : "var(--line)",
            }}
          />
        ))}
      </div>
      {!!data.recent.length && (
        <>
          <h3>Recent lessons</h3>
          {data.recent.slice(0, compact ? 3 : 5).map((l) => (
            <Link
              className="line"
              key={l.id}
              to={"/courses/" + l.course_id + "/learn/" + l.id}
            >
              {l.title}
            </Link>
          ))}
        </>
      )}
    </section>
  );
}
export default function Analytics() {
  const courses = useData<Summary[]>("courses"),
    tasks = useData<Task[]>("tasks?limit=500"),
    sessions =
      useData<(Item & { date: string; seconds: number })[]>("sessions");
  return (
    <>
      <h1>Analytics</h1>
      <div className="columns">
        <Activity />
        <div className="stack">
          <form
            className="stack card"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              await save("sessions", {
                date: d.date,
                seconds: Number(d.minutes) * 60,
              });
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
          {sessions.data?.slice(0, 5).map((s) => (
            <div className="row" key={s.id}>
              <span className="grow">
                {s.date} · {mins(s.seconds)}
              </span>
              <Icon
                title="Remove session"
                onClick={() => remove("sessions/" + s.id)}
              >
                <Trash2 />
              </Icon>
            </div>
          ))}
        </div>
      </div>
      <h2>Upcoming goals</h2>
      <p>
        {tasks.data
          ?.filter((t) => t.date && t.date >= day() && !t.done)
          .reduce((n, t) => n + t.minutes, 0)}{" "}
        planned minutes
      </p>
      {courses.data
        ?.filter((c) => c.deadline)
        .map((c) => (
          <p key={c.id}>
            {c.title} · {c.deadline}
          </p>
        ))}
      <h2>Course completion</h2>
      <Courses items={courses.data || []} />
    </>
  );
}
