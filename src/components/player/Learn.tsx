import { LearnSkeleton } from "../ui/Skeletons";
import { onTabKeyDown } from "../../lib/tabs";
import { motion } from "motion/react";
import { SPRING_SNAPPY } from "../ui/Motion";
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
  PanelRight,
  Maximize2,
  Minimize2,
  Settings,
  Circle,
  CheckCircle2,
  RectangleHorizontal,
} from "lucide-react";
import { save, useAuth, useData, qc } from "../../services/api";
import { open } from "../../stores/dialog";
import { Icon, time } from "../ui/common";
import { AnimatedBookmarkGlyph } from "../ui/skiper";
import { Button } from "../ui/button";
import {
  latest,
  progress,
  safeHref,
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
  if (error && /not found/i.test(error.message)) {
    return (
      <div className="page">
        <div className="card stack" role="alert">
          <h2>Course not found or removed</h2>
          <p className="text-sm">
            This course or lesson may have been deleted.
          </p>
          <Button asChild>
            <Link to="/courses">Back to courses</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!data) return <LearnSkeleton error={error} />;
  const l =
    lid === "current"
      ? latest(data)
      : data.modules
          .flatMap((m) => m.lessons)
          .find((lesson) => lesson.id === lid);
  if (!l && lid !== "current")
    return (
      <div className="page stack" role="alert">
        <h2>Lesson not found or removed</h2>
        <Link className="link" to={"/courses/" + data.id}>
          Back to course
        </Link>
      </div>
    );
  if (!l)
    return (
      <div className="page">
        <Link className="link" to={"/courses/" + id + "/build"}>
          Add lessons in the course builder
        </Link>
      </div>
    );
  return <Room c={data} l={l} />;
}

function panelOpen(key: string) {
  try {
    return localStorage.getItem("currio:" + key) !== "closed";
  } catch {
    return true;
  }
}

function Room({ c, l }: { c: Full; l: Lesson }) {
  const path = "/courses/" + c.id,
    base = "lessons/" + l.id,
    nav = useNavigate(),
    [params] = useSearchParams();
  const [focus, setFocus] = useState(false),
    [theater, setTheater] = useState(false),
    [outline, setOutline] = useState(
      () => innerWidth > 900 && panelOpen("outline"),
    ),
    [wide, setWide] = useState(innerWidth > 1100),
    [studyPane, setStudyPane] = useState(() => panelOpen("tools")),
    [outlineWidth, setOutlineWidth] = useState(() => {
      try {
        const saved = Number(localStorage.getItem("currio:outline-w"));
        return saved >= 240 && saved <= 440 ? saved : 300;
      } catch {
        return 300;
      }
    }),
    [draggingOutline, setDraggingOutline] = useState(false),
    [paneWidth, setPaneWidth] = useState(() => {
      try {
        const saved = Number(localStorage.getItem("currio:pane-w"));
        return saved >= 280 && saved <= 520 ? saved : 340;
      } catch {
        return 340;
      }
    }),
    [draggingPane, setDraggingPane] = useState(false),
    [tab, choose] = useState("Notes"),
    [q, search] = useState(""),
    [savingUnderstanding, setSavingUnderstanding] = useState(false),
    [understandingError, setUnderstandingError] = useState(""),
    understandingSeqRef = useRef(0),
    player = useRef<Player | null>(null),
    activeLessonRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    const query = matchMedia("(min-width:1101px)");
    const resize = () => setWide(query.matches);
    query.addEventListener("change", resize);
    return () => query.removeEventListener("change", resize);
  }, []);
  useEffect(() => {
    try {
      if (innerWidth > 900)
        localStorage.setItem("currio:outline", outline ? "open" : "closed");
      if (wide)
        localStorage.setItem("currio:tools", studyPane ? "open" : "closed");
    } catch {
      /* preferences are optional */
    }
  }, [outline, studyPane, wide]);

  function startOutlineResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = outlineWidth;
    setDraggingOutline(true);
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(
        240,
        Math.min(440, Math.round(startW + (ev.clientX - startX))),
      );
      setOutlineWidth(next);
    };
    const onUp = () => {
      setDraggingOutline(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function startPaneResize(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const startX = e.clientX;
    const startW = paneWidth;
    setDraggingPane(true);
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(
        280,
        Math.min(520, Math.round(startW + (startX - ev.clientX))),
      );
      setPaneWidth(next);
    };
    const onUp = () => {
      setDraggingPane(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  useEffect(() => {
    try {
      localStorage.setItem("currio:outline-w", String(outlineWidth));
    } catch {
      // ignore storage errors
    }
  }, [outlineWidth]);

  useEffect(() => {
    try {
      localStorage.setItem("currio:pane-w", String(paneWidth));
    } catch {
      // ignore storage errors
    }
  }, [paneWidth]);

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
    try {
      const uid = useAuth.getState().user?.id;
      if (uid) {
        localStorage.setItem(
          `studyos:lastLesson:${uid}`,
          JSON.stringify({ courseId: c.id, lessonId: l.id }),
        );
      }
    } catch {
      // ignore storage quota errors
    }
    void save(
      base + "/progress",
      { active: true, course_id: c.id },
      "PUT",
      false,
    ).then(() =>
      qc.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith("courses"),
      }),
    );
    if (innerWidth <= 900) setOutline(false);
    const media = matchMedia("(max-width:900px)");
    const resize = () => setOutline(!media.matches && panelOpen("outline"));
    const key = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"], [role="menu"]')) return;
      if (e.key === "Escape") {
        if (media.matches) setOutline(false);
        setFocus(false);
        setTheater(false);
        return;
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (e.target as HTMLElement)?.isContentEditable
      )
        return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "j" && lessons[index + 1]) nav(url(lessons[index + 1]));
      else if (k === "k" && lessons[index - 1]) nav(url(lessons[index - 1]));
      else if (k === "f") setFocus((v) => !v);
      else if (k === "t") setTheater((v) => !v);
    };
    window.addEventListener("keydown", key);
    media.addEventListener("change", resize);
    window.scrollTo(0, 0);
    requestAnimationFrame(() => {
      activeLessonRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      media.removeEventListener("change", resize);
      window.removeEventListener("keydown", key);
    };
  }, [l.id, index]);

  async function checkpoint(seconds: number, end: boolean) {
    const seqAtStart = understandingSeqRef.current;
    const stored = await save<Progress>(
      base + "/progress",
      { seconds, ended: end, course_id: c.id },
      "PUT",
      false,
    );
    if (!stored) return;
    qc.setQueryData<Full>(
      ["courses/" + c.id, useAuth.getState().user?.id],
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
                            understanding:
                              seqAtStart !== understandingSeqRef.current
                                ? (x.progress?.understanding ?? null)
                                : (x.progress?.understanding ??
                                  stored.understanding ??
                                  null),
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

  async function updateUnderstanding(nextLevel: Progress["understanding"]) {
    if (savingUnderstanding) return;
    setSavingUnderstanding(true);
    setUnderstandingError("");
    const seq = ++understandingSeqRef.current;
    const res = await save<{
      ok: boolean;
      understanding: Progress["understanding"];
      progress?: Progress;
    }>(base + "/understanding", { understanding: nextLevel }, "PUT", false);
    if (!res) {
      setUnderstandingError(
        "Could not save understanding check-in. Please retry.",
      );
      setSavingUnderstanding(false);
      return;
    }
    const savedLevel = res.understanding ?? null;
    qc.setQueryData<Full>(
      ["courses/" + c.id, useAuth.getState().user?.id],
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
                            seconds:
                              x.progress?.seconds ??
                              res.progress?.seconds ??
                              0,
                            ended:
                              x.progress?.ended ?? res.progress?.ended ?? false,
                            completed:
                              x.progress?.completed ??
                              res.progress?.completed ??
                              null,
                            accessed:
                              x.progress?.accessed ??
                              res.progress?.accessed ??
                              "",
                            understanding:
                              seq === understandingSeqRef.current
                                ? savedLevel
                                : (x.progress?.understanding ?? savedLevel),
                          },
                        },
                  ),
                },
          ),
        },
    );
    await qc.invalidateQueries({
      predicate: (query) => {
        const key = String(query.queryKey[0]);
        return key === "courses/" + c.id || key.startsWith("analytics");
      },
    });
    setSavingUnderstanding(false);
  }

  const paneTabs = ["Notes", "Practice", "Resources", "Summary"];
  const safeUrl = safeHref(l.url);
  const showStudyPane = wide && studyPane && !focus && !theater;
  const gridClass =
    "room-grid " +
    (showStudyPane ? "with-pane " : "") +
    (!outline || focus ? "no-outline " : "");

  const studyContent = (
    <div className="stack">
      <div
        className="tabs row wrap"
        role="tablist"
        aria-label="Study tools"
        onKeyDown={(e) => onTabKeyDown(e, paneTabs, tab, choose)}
      >
        {paneTabs.map((t) => (
          <button
            key={t}
            role="tab"
            className="tab-motion-btn"
            id={"tool-" + t}
            aria-controls="study-tool"
            tabIndex={t === tab ? 0 : -1}
            aria-selected={t === tab}
            onClick={() => choose(t)}
          >
            {t}
            {t === tab && (
              <motion.span
                layoutId="learn-pane-tab-indicator"
                className="tab-motion-line"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
          </button>
        ))}
      </div>
      <div
        id="study-tool"
        role="tabpanel"
        aria-labelledby={"tool-" + tab}
        tabIndex={0}
      >
        {tab === "Notes" && (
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
      </div>
    </div>
  );

  return (
    <div className={"room" + (focus ? " is-focused" : "")}>
      <header className="bar row">
        <Icon title="Back to course" onClick={() => nav(path)}>
          <ArrowLeft />
        </Icon>
        {!focus && (
          <Icon
            title="Toggle outline"
            pressed={outline}
            tooltip
            onClick={() => setOutline(!outline)}
          >
            <PanelLeft />
          </Icon>
        )}
        <div className="grow truncate">
          <span className="text-sm font-medium">{c.title}</span>
          <small className="block truncate">{current.title}</small>
        </div>
        <div className="hidden md:block w-36">
          <Meter {...progress(lessons)} />
        </div>
        {!focus && (
          <Icon
            title={theater ? "Exit theater mode" : "Theater mode"}
            pressed={theater}
            tooltip
            shortcuts={["T"]}
            onClick={() => setTheater((v) => !v)}
          >
            <RectangleHorizontal />
          </Icon>
        )}
        <Icon
          title={focus ? "Exit focus mode" : "Focus mode"}
          pressed={focus}
          tooltip
          shortcuts={focus ? ["F", "Escape"] : ["F"]}
          onClick={() => setFocus((v) => !v)}
        >
          {focus ? <Minimize2 /> : <Maximize2 />}
        </Icon>
        {wide && !focus && !theater && (
          <Icon
            title="Toggle study panel"
            pressed={showStudyPane}
            tooltip
            onClick={() => setStudyPane((v) => !v)}
          >
            <PanelRight />
          </Icon>
        )}
        {!focus && (
          <Icon
            title="Course settings"
            tooltip
            onClick={() => open("course", { course: c })}
          >
            <Settings />
          </Icon>
        )}
      </header>

      <div className={gridClass}>
        {outline && !focus && (
          <>
            <button
              className="shade"
              aria-label="Close outline"
              onClick={() => setOutline(false)}
            />
            <aside
              aria-label="Curriculum"
              className="outline stack fx-edge-scroll"
              style={{ ["--outline-w" as string]: `${outlineWidth}px` }}
            >
              <div className="row">
                <h3 className="grow">Curriculum</h3>
                <Icon title="Hide outline" onClick={() => setOutline(false)}>
                  <PanelLeft />
                </Icon>
              </div>
              <input
                value={q}
                placeholder="Search lessons"
                aria-label="Search lessons"
                onChange={(e) => search(e.target.value)}
              />
              {q &&
                !lessons.some((x) =>
                  x.title.toLowerCase().includes(q.toLowerCase()),
                ) && <p role="status">No matching lessons</p>}
              {c.modules
                .filter(
                  (m) =>
                    !q ||
                    m.lessons.some((x) =>
                      x.title.toLowerCase().includes(q.toLowerCase()),
                    ),
                )
                .map((m) => (
                  <details
                    open={!!q || current.id === m.id}
                    key={m.id + ":" + (current.id === m.id ? "active" : "idle")}
                  >
                    <summary className="tabular">
                      {m.title} · {progress(m.lessons).percent}%
                    </summary>
                    {m.lessons
                      .filter((x) =>
                        x.title.toLowerCase().includes(q.toLowerCase()),
                      )
                      .map((x) => {
                        const isActive = x.id === l.id;
                        return (
                          <Link
                            key={x.id}
                            ref={isActive ? activeLessonRef : undefined}
                            title={x.title}
                            aria-label={
                              x.title +
                              (x.progress?.completed
                                ? ", completed"
                                : ", incomplete")
                            }
                            aria-current={isActive ? "page" : undefined}
                            className={
                              "lesson-nav-row line interactive " +
                              (isActive ? "active-lesson" : "")
                            }
                            to={url(x)}
                          >
                            {x.progress?.completed ? (
                              <CheckCircle2 className="lesson-nav-icon green" />
                            ) : (
                              <Circle className="lesson-nav-icon" />
                            )}
                            <span className="lesson-nav-title">{x.title}</span>
                            {!!x.duration && (
                              <span className="lesson-nav-dur">
                                {time(x.duration)}
                              </span>
                            )}
                          </Link>
                        );
                      })}
                  </details>
                ))}
            </aside>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize curriculum sidebar"
              aria-valuemin={240}
              aria-valuemax={440}
              aria-valuenow={outlineWidth}
              tabIndex={0}
              className={
                "outline-resizer hidden md:block" +
                (draggingOutline ? " is-dragging" : "")
              }
              onPointerDown={startOutlineResize}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setOutlineWidth((w) => Math.min(440, w + 20));
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setOutlineWidth((w) => Math.max(240, w - 20));
                }
              }}
            />
          </>
        )}

        <main
          className={
            "lesson stack " +
            (focus ? "focus " : "") +
            (theater ? "theater" : "")
          }
        >
          <div className="stack lesson-reader" key={l.id}>
            <header className="lesson-heading">
              <small>Lesson {index + 1} of {lessons.length} · {current.title} · {l.required ? "Required" : "Optional"}</small>
              <progress className="lesson-pace" aria-label="Lessons completed" value={lessons.filter(item=>item.progress?.completed).length} max={lessons.length} />
              <div className="row">
                <h1 className="grow min-w-0">{l.title}</h1>
                <Icon
                  title={bookmark ? "Remove bookmark" : "Bookmark lesson"}
                  tooltip
                  onClick={() =>
                    bookmark
                      ? save("bookmarks/" + bookmark.id, undefined, "DELETE")
                      : save("bookmarks", { lesson_id: l.id, title: l.title })
                  }
                >
                  <AnimatedBookmarkGlyph saved={Boolean(bookmark)} />
                </Icon>
              </div>
            </header>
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
                {l.description ? (
                  <Render body={l.description} />
                ) : (
                  <p>
                    No lesson content yet. Edit this lesson to add Markdown
                    notes or instructions.
                  </p>
                )}
                {safeUrl && (
                  <a
                    className="link"
                    target="_blank"
                    rel="noopener noreferrer"
                    href={safeUrl}
                  >
                    Open resource ↗
                  </a>
                )}
              </article>
            )}

            {(l.creator || l.kind) && (
              <small>
                {[
                  l.kind,
                  l.creator,
                  l.original && l.title !== l.original
                    ? "Original · " + l.original
                    : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
            )}
            <div className="row wrap lesson-actions">
              <Icon
                title="Previous lesson"
                tooltip
                shortcuts={["K"]}
                disabled={!index}
                onClick={() => nav(url(lessons[index - 1]))}
              >
                <ChevronLeft />
              </Icon>
              <span className="tabular text-sm">
                {index + 1} / {lessons.length}
              </span>
              <Icon
                title="Next lesson"
                tooltip
                shortcuts={["J"]}
                disabled={index === lessons.length - 1}
                onClick={() => nav(url(lessons[index + 1]))}
              >
                <ChevronRight />
              </Icon>
              <span className="grow" />
              <Button
                aria-pressed={!!done}
                variant={done ? "secondary" : "default"}
                onClick={() => save(base + (done ? "/reset" : "/complete"))}
              >
                <Check />
                {done ? "Completed" : "Mark complete"}
              </Button>
            </div>

            <div className="stack !gap-1.5">
              <div
                className="row wrap !gap-2 items-center text-xs"
                role="group"
                aria-label="Lesson understanding check-in"
              >
                <span className="muted">How well did you understand this lesson?</span>
                {(
                  [
                    ["revisit", "Need to revisit"],
                    ["partial", "Partially understood"],
                    ["understood", "Understood"],
                    ["independent", "Can apply independently"],
                  ] as const
                ).map(([value, label]) => {
                  const active = l.progress?.understanding === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={savingUnderstanding}
                      aria-pressed={active}
                      className={"learn-u-pill" + (active ? " is-active" : "")}
                      onClick={() => void updateUnderstanding(active ? null : value)}
                    >
                      {active && (
                        <motion.span
                          layoutId="learn-understanding-pill"
                          className="learn-u-pill-bg"
                          transition={SPRING_SNAPPY}
                          aria-hidden="true"
                        />
                      )}
                      <span className="learn-u-pill-label">{label}</span>
                    </button>
                  );
                })}
                {savingUnderstanding && (
                  <small className="muted" role="status">
                    Saving…
                  </small>
                )}
              </div>
              {understandingError && (
                <small role="alert" className="text-[var(--danger)]">
                  {understandingError}
                </small>
              )}
            </div>

            {!focus && (
              <div className="stack">
                {l.kind === "YouTube" && l.description && (
                  <Render body={l.description} />
                )}
                {(l.objectives || c.objectives) && (
                  <p className="text-sm">
                    <strong>Objectives:</strong> {l.objectives || c.objectives}
                  </p>
                )}
              </div>
            )}

            <Timer lesson={l.id} />
            {!focus && !wide && (
              <details className="card study-disclosure">
                <summary>
                  <PanelRight aria-hidden="true" />
                  Study tools
                  <ChevronRight className="study-disclosure-arrow" aria-hidden="true" />
                </summary>
                <div className="study-disclosure-content">{studyContent}</div>
              </details>
            )}
          </div>
        </main>

        {showStudyPane && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize study panel"
              aria-valuemin={280}
              aria-valuemax={520}
              aria-valuenow={paneWidth}
              tabIndex={0}
              className={"pane-resizer" + (draggingPane ? " is-dragging" : "")}
              onPointerDown={startPaneResize}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  setPaneWidth((w) => Math.min(520, w + 20));
                } else if (e.key === "ArrowRight") {
                  e.preventDefault();
                  setPaneWidth((w) => Math.max(280, w - 20));
                }
              }}
            />
            <aside
              className="study-pane fx-edge-scroll"
              style={{ ["--study-pane-w" as string]: `${paneWidth}px` }}
            >
              {studyContent}
            </aside>
          </>
        )}
      </div>
    </div>
  );
}
