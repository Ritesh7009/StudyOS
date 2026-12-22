import { useState } from "react";
import { Link } from "react-router-dom";
import { Pencil, Trash2, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import { save, useData, remove } from "../../services/api";
import { LessonSelect } from "../resources/Resources";
import type { Item, Path, Summary } from "../../types";
import Practice from "./Practice";
export type Task = Item & {
  date: string | null;
  lesson_id: string;
  course_id: string;
  done: boolean;
  minutes: number;
  kind: string;
};
export type Prefs = {
  daily: number;
  days: number[];
  auto_complete: boolean;
  auto_next: boolean;
  theme: string;
};
export function day(d = new Date()) {
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function dates(n: number, start = new Date()) {
  return Array.from({ length: n }, (_, i) =>
    day(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)),
  );
}
export function Tasks({
  items,
  edit,
}: {
  items: Task[];
  edit?: (t: Task) => void;
}) {
  return (
    <div>
      {!items.length ? (
        <p>No tasks scheduled.</p>
      ) : (
        items.map((t) => (
          <div className="line row" key={t.id}>
            <input
              type="checkbox"
              aria-label={"Complete " + t.title}
              checked={t.done}
              onChange={() => save("tasks/" + t.id, { done: !t.done }, "PATCH")}
            />
            <div className="grow">
              <div className={t.done ? "line-through muted" : ""}>
                {t.lesson_id ? (
                  <Link
                    to={"/courses/" + t.course_id + "/learn/" + t.lesson_id}
                  >
                    {t.title}
                  </Link>
                ) : (
                  t.title
                )}
              </div>
              <small>
                {t.kind} · {t.minutes} min {t.date && " · " + t.date}
              </small>
            </div>
            {edit && (
              <div className="row !gap-0">
                <Icon title="Edit task" onClick={() => edit(t)}>
                  <Pencil />
                </Icon>
                <Icon
                  title="Delete task"
                  onClick={() => remove("tasks/" + t.id, t.title)}
                >
                  <Trash2 />
                </Icon>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}
function Generate({ close }: { close: () => void }) {
  const paths = useData<Path[]>("paths"),
    courses = useData<Summary[]>("courses?limit=200&sort=name");
  const [items, set] = useState<Task[]>(),
    [busy, wait] = useState(false);
  return (
    <Modal title="Plan remaining lessons" close={close}>
      {!items ? (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const { source, ...d } = values(e.currentTarget),
              [k, id] = source.split("/");
            wait(true);
            set(
              await save<Task[]>(
                "planner/preview",
                { ...d, [k]: id },
                "POST",
                false,
              ),
            );
            wait(false);
          }}
        >
          <label>
            Course or path
            <select required name="source">
              {paths.data?.map((p) => (
                <option value={"path_id/" + p.id} key={p.id}>
                  Path · {p.title}
                </option>
              ))}
              {courses.data?.map((c) => (
                <option value={"course_id/" + c.id} key={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <div className="pair">
            <label>
              Start
              <input name="start" type="date" required defaultValue={day()} />
            </label>
            <label>
              End
              <input name="end" type="date" required />
            </label>
          </div>
          <label>
            Minutes for lessons without duration
            <input
              type="number"
              min="1"
              required
              name="fallback"
              defaultValue={20}
            />
          </label>
          <p>
            Uses your study days and daily target in Settings. Lessons follow
            course and path order.
          </p>
          <Button disabled={busy}>Review schedule</Button>
        </form>
      ) : (
        <>
          {!items.length && <p>No remaining lessons to schedule.</p>}
          {items.map((t, i) => (
            <div className="stack line" key={i}>
              {t.title}
              <div className="row">
                <input
                  aria-label="Date"
                  type="date"
                  value={t.date || ""}
                  onChange={(e) =>
                    set(
                      items.map((x, j) =>
                        i === j ? { ...x, date: e.target.value } : x,
                      ),
                    )
                  }
                />
                <input
                  aria-label="Minutes"
                  type="number"
                  min="1"
                  value={t.minutes}
                  onChange={(e) =>
                    set(
                      items.map((x, j) =>
                        i === j ? { ...x, minutes: Number(e.target.value) } : x,
                      ),
                    )
                  }
                />
                <Icon
                  title="Exclude"
                  onClick={() => set(items.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Icon>
              </div>
            </div>
          ))}
          <Button variant="secondary" onClick={() => set(undefined)}>
            Back
          </Button>
          <Button
            disabled={!items.length || busy}
            onClick={async () => {
              wait(true);
              if (await save("planner/apply", items)) close();
              wait(false);
            }}
          >
            Save schedule
          </Button>
        </>
      )}
    </Modal>
  );
}
export default function Planner() {
  const [tab, view] = useState("Today"),
    [edit, set] = useState<Task | null>(),
    [generate, plan] = useState(false),
    [offset, shift] = useState(0);
  const { data, error } = useData<Task[]>("tasks?limit=500"),
    today = day(),
    prefs = useData<Prefs>("preferences");
  const start = new Date(),
    month = tab === "Month";
  if (month)
    start.setFullYear(start.getFullYear(), start.getMonth() + offset, 1);
  else start.setDate(start.getDate() - start.getDay() + offset * 7);
  const range = dates(
    month
      ? new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate()
      : 7,
    start,
  );
  const items =
    data
      ?.filter((t) =>
        tab === "Today"
          ? t.date === today
          : tab === "Upcoming"
            ? t.date && t.date > today
            : tab === "Backlog"
              ? (!t.date || t.date < today) && !t.done
              : t.date && range.includes(t.date),
      )
      .sort((a, b) => (a.date || "").localeCompare(b.date || "")) || [];
  return (
    <>
      <div className="row wrap">
        <h1 className="grow">Study Planner</h1>
        <Button variant="secondary" onClick={() => plan(true)}>
          Generate schedule
        </Button>
        <Button onClick={() => set(null)}>
          <Plus />
          New task
        </Button>
      </div>
      <div className="tabs row wrap">
        {["Today", "Week", "Month", "Upcoming", "Backlog"].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            onClick={() => {
              view(t);
              shift(0);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <p>
        Daily target · {prefs.data?.daily} min ·{" "}
        <Link className="link" to="/settings">
          Edit preferences
        </Link>
      </p>
      {(tab === "Week" || month) && (
        <>
          <div className="row">
            <Icon title="Earlier" onClick={() => shift(offset - 1)}>
              <ChevronLeft />
            </Icon>
            {range[0]} – {range.at(-1)}
            <Icon title="Later" onClick={() => shift(offset + 1)}>
              <ChevronRight />
            </Icon>
          </div>
          <div className="calendar">
            {range.map((d, i) => (
              <div
                key={d}
                style={{
                  gridColumnStart: i === 0 ? start.getDay() + 1 : undefined,
                }}
              >
                <small>
                  {new Date(d + "T12:00").toLocaleDateString("en", {
                    weekday: "short",
                  })}
                </small>
                <br />
                {Number(d.slice(-2))}
                {items
                  .filter((t) => t.date === d)
                  .map((t) => (
                    <button
                      key={t.id}
                      className="link block text-left"
                      onClick={() => set(t)}
                    >
                      {t.title}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </>
      )}
      {data ? <Tasks items={items} edit={set} /> : <Loading error={error} />}
      <Practice />
      {generate && <Generate close={() => plan(false)} />}
      {edit !== undefined && (
        <Modal
          title={edit ? "Edit task" : "New task"}
          close={() => set(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              if (
                await save(
                  edit ? "tasks/" + edit.id : "tasks",
                  {
                    ...d,
                    date: d.date || null,
                    lesson_id: d.lesson_id || null,
                  },
                  edit ? "PATCH" : "POST",
                )
              )
                set(undefined);
            }}
          >
            <label>
              Task title
              <input name="title" required defaultValue={edit?.title} />
            </label>
            <label>
              Type
              <select name="kind" defaultValue={edit?.kind}>
                {["Study", "Lesson", "Revision", "Practice"].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <LessonSelect initial={edit?.lesson_id} />
            <label>
              Date (blank for backlog)
              <input
                type="date"
                name="date"
                defaultValue={edit ? edit.date || "" : today}
              />
            </label>
            <label>
              Planned minutes
              <input
                name="minutes"
                type="number"
                min="0"
                defaultValue={edit?.minutes || 25}
              />
            </label>
            <Button>Save task</Button>
          </form>
        </Modal>
      )}
    </>
  );
}
