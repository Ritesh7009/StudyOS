import { Link } from "react-router-dom";
import {
  ListVideo,
  Plus,
  ArrowRight,
  NotebookPen,
  Video,
  Route,
} from "lucide-react";
import { lazy, Suspense } from "react";
import { useAuth, useData } from "../../services/api";
import { open } from "../../stores/dialog";
import { Button } from "../../components/ui/button";
import { Loading, time } from "../../components/ui/common";
import { latest, type Summary, type Full } from "../../types";
import { Courses, Meter } from "../courses/List";
import { Tasks, day, type Task, type Prefs } from "../planner/Planner";
const Activity = lazy(() =>
  import("../analytics/Analytics").then((m) => ({ default: m.Activity })),
);
export default function Home() {
  const user = useAuth((s) => s.user)!,
    { data, error } = useData<Summary[]>("courses?limit=5");
  const c = data?.[0],
    full = useData<Full>("courses/" + c?.id, !!c?.accessed),
    l = full.data && latest(full.data);
  const tasks = useData<Task[]>("tasks?limit=500"),
    today = tasks.data?.filter((t) => t.date === day()) || [],
    prefs = useData<Prefs>("preferences");
  if (!data) return <Loading error={error} />;
  return (
    <>
      <div>
        <p className="mb-2">
          {new Date().toLocaleDateString("en", {
            weekday: "long",
            month: "long",
            day: "numeric",
          })}
        </p>
        <h1>
          Welcome{c?.accessed ? " back" : ""}, {user.name.split(" ")[0]}
        </h1>
      </div>
      <div className="home">
        <section className="stack">
          <div className="banner stack">
            {l && c ? (
              <>
                <small>Continue learning</small>
                <h2>{c.title}</h2>
                <div>
                  {l.title} · {time(l.progress?.seconds || 0)}
                </div>
                <Meter {...c} />
                <Button asChild>
                  <Link to={"/courses/" + c.id + "/learn/" + l.id}>
                    Resume
                    <ArrowRight />
                  </Link>
                </Button>
              </>
            ) : (
              <>
                <h2>
                  {user.demo
                    ? "Explore your Python roadmap"
                    : c
                      ? "Build your next lesson"
                      : "Start your first course"}
                </h2>
                <p>
                  {user.demo
                    ? "13 courses with empty modules, ready for your own resources."
                    : "Import a YouTube playlist or organize your own lessons."}
                </p>
                <div className="row wrap">
                  {user.demo ? (
                    <Button asChild>
                      <Link to="/paths">
                        View learning path <ArrowRight />
                      </Link>
                    </Button>
                  ) : (
                    <Button onClick={() => open("playlist")}>
                      <ListVideo />
                      Import playlist
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => open("course")}>
                    <Plus />
                    Create course
                  </Button>
                </div>
              </>
            )}
          </div>
          {!!data.length && (
            <>
              <div className="row mt-3">
                <h2 className="grow">My Courses</h2>
                <Link className="link" to="/courses">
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
              <h3 className="grow">Today’s study plan</h3>
              <Link aria-label="Open planner" to="/planner">
                <ArrowRight />
              </Link>
            </div>
            <p>
              {prefs.data?.daily} min target ·{" "}
              {today.filter((t) => t.done).length}/{today.length} tasks done
            </p>
            <Tasks items={today} />
            <Button variant="secondary" asChild>
              <Link to="/planner">Plan study time</Link>
            </Button>
          </section>
          <h3 className="mt-3">Quick actions</h3>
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
                className="row line w-full interactive"
                key={mode}
                onClick={() => open(mode)}
              >
                <I />
                {label}
              </button>
            ))}
          </div>
        </aside>
      </div>
    </>
  );
}
