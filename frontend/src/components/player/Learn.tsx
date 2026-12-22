import Timer from "./Timer";
import Resources from "../../features/resources/Resources";
import Practice from "../../features/planner/Practice";
import { useEffect, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  PanelLeft,
  Maximize2,
  Minimize2,
  Bookmark,
  Settings,
  Circle,
  CheckCircle2,
} from "lucide-react";
import { save, useData, qc } from "../../services/api";
import { open } from "../../stores/dialog";
import { Icon, Loading, time } from "../ui/common";
import { Button } from "../ui/button";
import {
  latest,
  progress,
  type Full,
  type Lesson,
  type Item,
  type Progress,
} from "../../types";
import { Meter } from "../../features/courses/List";
import YouTube, { type Player } from "./YouTube";
import Notes, { Render, Summary } from "../../features/notes/Notes";
export default function Learn() {
  const { id, lid } = useParams(),
    { data, error } = useData<Full>("courses/" + id);
  if (!data) return <Loading error={error} />;
  const l =
    data.modules.flatMap((m) => m.lessons).find((l) => l.id === lid) ||
    latest(data);
  if (!l)
    return (
      <Link to={"/courses/" + id + "/build"}>
        Add lessons in the course builder
      </Link>
    );
  return <Room c={data} l={l} />;
}
function Room({ c, l }: { c: Full; l: Lesson }) {
  const path = "/courses/" + c.id,
    base = "lessons/" + l.id,
    nav = useNavigate(),
    [params] = useSearchParams();
  const [focus, set] = useState(false),
    [outline, show] = useState(innerWidth > 850),
    [tab, choose] = useState("Overview"),
    [q, search] = useState(""),
    player = useRef<Player | null>(null);
  const lessons = c.modules.flatMap((m) => m.lessons),
    index = lessons.indexOf(l),
    current = c.modules.find((m) => m.id === l.module_id)!,
    done = l.progress?.completed;
  const prefs = useData<{ auto_complete: boolean; auto_next: boolean }>(
    "preferences",
  ).data;
  const bookmark = useData<Item[]>("bookmarks?lesson_id=" + l.id).data?.[0];
  const url = (lesson: Lesson) => path + "/learn/" + lesson.id;
  useEffect(() => {
    void save(base + "/progress", { active: true }, "PUT", false).then(() =>
      qc.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("courses"),
      }),
    );
    if (innerWidth <= 850) show(false);
    const media = matchMedia("(max-width:850px)");
    const resize = () => show(!media.matches);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && media.matches) show(false);
    };
    window.addEventListener("keydown", escape);
    media.addEventListener("change", resize);
    window.scrollTo(0, 0);
    return () => {
      media.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, [l.id]);
  async function checkpoint(seconds: number, end: boolean) {
    const stored = await save<Progress>(
      base + "/progress",
      { seconds, ended: end },
      "PUT",
      false,
    );
    if (!stored) return;
    qc.setQueryData<Full>(
      ["courses/" + c.id],
      (old) =>
        old && {
          ...old,
          modules: old.modules.map((m) =>
            m.id !== l.module_id
              ? m
              : {
                  ...m,
                  lessons: m.lessons.map((x) =>
                    x.id !== l.id
                      ? x
                      : {
                          ...x,
                          progress: {
                            ...stored,
                            completed:
                              x.progress?.completed ?? stored.completed,
                          },
                        },
                  ),
                },
          ),
        },
    );
    void qc.invalidateQueries({ queryKey: ["analytics"] });
    if (end && prefs?.auto_complete && !done) await save(base + "/complete");
    if (end && prefs?.auto_next && lessons[index + 1])
      nav(url(lessons[index + 1]));
  }
  const tabs = ["Overview", "My Notes", "Resources", "Practice", "Summary"];
  return (
    <div className="room">
      <header className="bar row">
        <Icon title="Back to course" onClick={() => nav(path)}>
          <ArrowLeft />
        </Icon>
        {!focus && (
          <Icon title="Course outline" onClick={() => show(!outline)}>
            <PanelLeft />
          </Icon>
        )}
        <div className="grow truncate">
          {c.title}
          <small className="block truncate">{current.title}</small>
        </div>
        <div className="hidden md:block w-40">
          <Meter {...progress(lessons)} />
        </div>
        <Icon title="Focus mode" onClick={() => set(!focus)}>
          {focus ? <Minimize2 /> : <Maximize2 />}
        </Icon>
        <Icon
          title="Course settings"
          onClick={() => open("course", { course: c })}
        >
          <Settings />
        </Icon>
      </header>
      <div className="flex">
        {outline && !focus && (
          <>
            <button
              className="shade"
              aria-label="Close outline"
              onClick={() => show(false)}
            />
            <aside className="outline stack">
              <div className="row">
                <h3 className="grow">Course content</h3>
                <Icon title="Hide outline" onClick={() => show(false)}>
                  <PanelLeft />
                </Icon>
              </div>
              <input
                placeholder="Search lessons"
                aria-label="Search lessons"
                onChange={(e) => search(e.target.value)}
              />
              {c.modules.map((m) => (
                <details open={!!q || current.id === m.id} key={m.id}>
                  <summary>
                    {m.title} · {progress(m.lessons).percent}%
                  </summary>
                  {m.lessons
                    .filter((x) =>
                      x.title.toLowerCase().includes(q.toLowerCase()),
                    )
                    .map((x) => (
                      <Link
                        key={x.id}
                        className={
                          "row line interactive " +
                          (x.id === l.id ? "demo" : "")
                        }
                        to={url(x)}
                      >
                        {x.progress?.completed ? (
                          <CheckCircle2 className="green" />
                        ) : (
                          <Circle />
                        )}
                        <span className="grow">{x.title}</span>
                        {!!x.duration && <time>{time(x.duration)}</time>}
                      </Link>
                    ))}
                </details>
              ))}
            </aside>
          </>
        )}
        <main className={"lesson stack grow " + (focus ? "focus" : "")}>
          <div className="stack" key={l.id}>
            {l.kind === "YouTube" ? (
              <YouTube
                key={params.get("t")}
                lesson={l}
                player={player}
                checkpoint={checkpoint}
                seek={params.has("t") ? Number(params.get("t")) : undefined}
              />
            ) : (
              <article className="card stack">
                <small>{l.kind}</small>
                <Render body={l.description} />
                {l.url && (
                  <a
                    className="link"
                    target="_blank"
                    rel="noreferrer"
                    href={l.url}
                  >
                    Open resource ↗
                  </a>
                )}
              </article>
            )}
            <div className="row">
              <h1 className="grow">{l.title}</h1>
              <Icon
                title={bookmark ? "Remove bookmark" : "Bookmark lesson"}
                onClick={() =>
                  bookmark
                    ? save("bookmarks/" + bookmark.id, undefined, "DELETE")
                    : save("bookmarks", { lesson_id: l.id, title: l.title })
                }
              >
                <Bookmark fill={bookmark ? "currentColor" : "none"} />
              </Icon>
            </div>
            {l.creator && (
              <p>
                YouTube · {l.creator}
                {l.original && l.title !== l.original
                  ? " · Original title · " + l.original
                  : ""}
              </p>
            )}
            <div className="row wrap">
              <Icon
                title="Previous lesson"
                disabled={!index}
                onClick={() => nav(url(lessons[index - 1]))}
              >
                <ChevronLeft />
              </Icon>
              <span>
                {index + 1} / {lessons.length}
              </span>
              <Icon
                title="Next lesson"
                disabled={index === lessons.length - 1}
                onClick={() => nav(url(lessons[index + 1]))}
              >
                <ChevronRight />
              </Icon>
              <span className="grow" />
              <Button
                variant={done ? "secondary" : "default"}
                onClick={() => save(base + (done ? "/reset" : "/complete"))}
              >
                <Check />
                {done ? "Mark incomplete" : "Mark complete"}
              </Button>
            </div>
            {!focus && (
              <>
                <div className="tabs row wrap">
                  {tabs.map((t) => (
                    <button
                      key={t}
                      aria-pressed={t === tab}
                      onClick={() => choose(t)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {tab === "Overview" && (
                  <>
                    <Render
                      body={
                        (l.kind === "YouTube" ? l.description : "") ||
                        c.description ||
                        current.title
                      }
                    />
                    <p>{l.objectives || c.objectives}</p>
                  </>
                )}
                {tab === "My Notes" && (
                  <Notes
                    lesson={l.id}
                    position={
                      l.video_id
                        ? () =>
                            player.current?.getCurrentTime() ??
                            l.progress?.seconds ??
                            l.start
                        : undefined
                    }
                    seek={(t) => player.current?.seekTo(t, true)}
                  />
                )}
                {tab === "Practice" && <Practice lesson={l} />}
                {tab === "Resources" && <Resources lesson={l.id} />}
                {tab === "Summary" && <Summary lesson={l.id} />}
              </>
            )}
          </div>
          <div className="row wrap" hidden={focus}>
            <Timer lesson={l.id} />
            <small>
              Stop to record your time before leaving the workspace.
            </small>
          </div>
        </main>
      </div>
    </div>
  );
}
