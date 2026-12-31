import { useEffect, useRef, useMemo, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  Circle,
  Code2,
  FileCode2,
  Film,
  Layers,
  ListChecks,
  NotebookPen,
  PanelLeft,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  Sigma,
  X,
} from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { EASE_CURRIO, FlipCard, SPRING_SNAPPY } from "../../components/ui/Motion";
import { ExpandableTabs, SwipeCardDeck } from "../../components/ui/skiper";
import { LabeledProgressBar, NumberFlow } from "../../components/ui/flagship";
import { CopyConfirmButton } from "../../components/ui/effects";
import { Checkbox } from "../../components/ui/primitives";
import { useAuth } from "../../services/api";
import {
  courses,
  courseNames,
  readSubject,
  subjects,
  type DemoLesson,
  type Subject,
} from "./sample";
import { Scene } from "./Scene";
import { DemoShutterReveal } from "./DemoTransition";
import "./demo.css";

const SUBJECT_ICONS: Record<Subject, typeof Film> = {
  editing: Film,
  photo: Camera,
  python: Code2,
  math: Sigma,
};

const SUBJECT_ACCENTS: Record<Subject, string> = {
  editing: "#9b6610",
  photo: "#227a72",
  python: "#315fad",
  math: "#6d4aa3",
};

const SAMPLE_OUTPUTS: Record<string, string> = {
  "py-1": "Hello, Maya",
  "py-2": "0",
  "py-3": "Currio Workspace",
  "py-4": "LessonInput(title='Intro', duration=12)",
  "py-5": "PASSED test_api.py::test_missing_course_returns_404",
};

const PY_KEYWORDS = new Set([
  "def",
  "return",
  "for",
  "in",
  "import",
  "with",
  "as",
  "class",
  "assert",
  "yield",
  "from",
]);

function highlightPythonLine(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRe = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let idx = 0;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) {
      parts.push(line.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('"') || tok.startsWith("'")) {
      parts.push(
        <span key={idx++} className="dm-tok-str">
          {tok}
        </span>,
      );
    } else if (/^\d+$/.test(tok)) {
      parts.push(
        <span key={idx++} className="dm-tok-num">
          {tok}
        </span>,
      );
    } else if (PY_KEYWORDS.has(tok)) {
      parts.push(
        <span key={idx++} className="dm-tok-kw">
          {tok}
        </span>,
      );
    } else if (tok === "str" || tok === "int" || tok === "BaseModel") {
      parts.push(
        <span key={idx++} className="dm-tok-type">
          {tok}
        </span>,
      );
    } else if (tok === "print" || tok === "range" || tok === "next" || tok === "open") {
      parts.push(
        <span key={idx++} className="dm-tok-fn">
          {tok}
        </span>,
      );
    } else {
      parts.push(tok);
    }
    last = m.index + tok.length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts;
}

function parseSeconds(duration: string): number {
  const parts = duration.split(":").map(Number);
  if (parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return parts[0] * 60 + parts[1];
  }
  return 0;
}

function formatTotal(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function DemoWorkspace() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const reduced = useReducedMotion();
  const navState = location.state as {
    revealDemo?: boolean;
    transitionTitle?: string;
    transitionSubject?: string;
  } | null;

  const [revealOnEntry] = useState(
    () => navigationType === "PUSH" && navState?.revealDemo === true,
  );
  const signedIn = useAuth((s) => Boolean(s.user));
  const [params, setParams] = useSearchParams();
  const initialSubject = readSubject(
    params.get("subject") ??
      (params.get("lesson")?.startsWith("py-") ? "python" : null),
  );

  const [subject, setSubject] = useState<Subject>(initialSubject);
  const original = courses[subject];
  const sample = useMemo(() => original.flatMap((m) => m.lessons), [original]);
  const defaultTitle =
    subject === "python"
      ? "My Python module"
      : "My " + subjects[subject].toLowerCase() + " module";

  const [modules, setModules] = useState(original);
  const [organizing, setOrganizing] = useState(() => params.get("organize") === "1");
  const [orgList, setOrgList] = useState<DemoLesson[]>(sample);
  const [selected, setSelected] = useState<string[]>(sample.map((l) => l.id));
  const [title, setTitle] = useState(defaultTitle);
  const allLessons = modules.flatMap((m) => m.lessons);
  const [activeId, setActiveId] = useState(() => {
    const requested = params.get("lesson");
    return sample.find((l) => l.id === requested)?.id ?? sample[0].id;
  });
  const [completed, setCompleted] = useState<string[]>([sample[0].id]);
  const [cardIdx, setCardIdx] = useState(() =>
    Math.max(
      0,
      sample.findIndex((l) => l.id === (params.get("lesson") || sample[0].id)),
    ),
  );
  const [cardExitDir, setCardExitDir] = useState<-1 | 1>(-1);
  const [revealed, setRevealed] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [revisitCount, setRevisitCount] = useState(0);
  const [notesByLesson, setNotesByLesson] = useState<Record<string, string>>({});
  const [draftsByLesson, setDraftsByLesson] = useState<Record<string, string>>({});
  const [outputShownFor, setOutputShownFor] = useState<Record<string, boolean>>({});
  const [companionTab, setCompanionTab] = useState<"note" | "card" | "practice">("note");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  // Keep URL synced so direct links and refresh restore subject, lesson & organize state
  useEffect(() => {
    const next = new URLSearchParams();
    next.set("subject", subject);
    if (organizing) next.set("organize", "1");
    else next.set("lesson", activeId);
    setParams(next, { replace: true });
  }, [subject, activeId, organizing, setParams]);

  const lessonsTrigger = useRef<HTMLButtonElement>(null);
  const closeLessons = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    const mobile = matchMedia("(max-width: 820px)");
    const close = () => setDrawerOpen(false);
    mobile.addEventListener("change", close);
    closeLessons.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      mobile.removeEventListener("change", close);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      lessonsTrigger.current?.focus();
    };
  }, [drawerOpen]);

  // Keyboard lesson navigation when not focused in a form field
  useEffect(() => {
    if (organizing || drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const idx = allLessons.findIndex((l) => l.id === activeId);
        const nextIdx = e.key === "ArrowLeft" ? idx - 1 : idx + 1;
        if (nextIdx >= 0 && nextIdx < allLessons.length) {
          const targetLesson = allLessons[nextIdx];
          setActiveId(targetLesson.id);
          setCardIdx(nextIdx);
          setRevealed(false);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [organizing, drawerOpen, allLessons, activeId]);

  const activeIdx = Math.max(
    0,
    allLessons.findIndex((l) => l.id === activeId),
  );
  const active = allLessons[activeIdx] || allLessons[0];
  const doneCount = completed.filter((id) => allLessons.some((l) => l.id === id)).length;
  const pct = allLessons.length ? Math.round((doneCount / allLessons.length) * 100) : 0;
  const card = allLessons[cardIdx % Math.max(1, allLessons.length)] ?? active;
  const noteValue = notesByLesson[active.id] ?? active.note;
  const noteWords = noteValue.trim() ? noteValue.trim().split(/\s+/).length : 0;
  const draftValue = draftsByLesson[active.id] ?? "";
  const isOutputOpen = Boolean(outputShownFor[active.id]);

  const selectedLessons = orgList.filter((l) => selected.includes(l.id));
  const selectedSeconds = selectedLessons.reduce((sum, l) => sum + parseSeconds(l.duration), 0);

  function switchSubject(next: Subject) {
    const nextModules = courses[next];
    const nextSample = nextModules.flatMap((m) => m.lessons);
    setSubject(next);
    setModules(nextModules);
    setOrgList(nextSample);
    setSelected(nextSample.map((l) => l.id));
    setTitle(
      next === "python"
        ? "My Python module"
        : "My " + subjects[next].toLowerCase() + " module",
    );
    setActiveId(nextSample[0].id);
    setCompleted([nextSample[0].id]);
    setCardIdx(0);
    setRevealed(false);
    setOrganizing(false);
    setDrawerOpen(false);
  }

  function moveOrgItem(idx: number, delta: number) {
    const target = idx + delta;
    if (target < 0 || target >= orgList.length) return;
    setOrgList((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  function toggleComplete(id: string) {
    setCompleted((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function advanceCard(rating: "again" | "good") {
    setCardExitDir(rating === "good" ? 1 : -1);
    setReviewedCount((c) => c + 1);
    if (rating === "again") setRevisitCount((c) => c + 1);
    setCardIdx((i) => (i + 1) % Math.max(1, allLessons.length));
    setRevealed(false);
  }

  function handleReset() {
    setModules(original);
    setOrgList(sample);
    setSelected(sample.map((l) => l.id));
    setTitle(defaultTitle);
    setCompleted([sample[0].id]);
    setActiveId(sample[0].id);
    setRevealed(false);
    setCardIdx(0);
    setReviewedCount(0);
    setRevisitCount(0);
    setNotesByLesson({});
    setDraftsByLesson({});
    setOutputShownFor({});
    setResetDone(true);
    window.setTimeout(() => setResetDone(false), 1500);
  }

  function copySafe(text: string) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  const outlineContent = (
    <>
      <div className="dm-course-head">
        <div className="dm-course-head-top">
          <div className="min-w-0 grow">
            <span className="dm-course-kicker">{subjects[subject]}</span>
            <h1 className="dm-course-title">{courseNames[subject]}</h1>
          </div>
          <button
            type="button"
            ref={closeLessons}
            className="dm-drawer-close"
            aria-label="Close lessons drawer"
            onClick={() => setDrawerOpen(false)}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <LabeledProgressBar
          compact
          value={doneCount}
          max={Math.max(1, allLessons.length)}
          label={`${doneCount} of ${allLessons.length} completed`}
          displayValue={`${pct}%`}
          ariaLabel="Preview completion"
        />
      </div>

      <div className="dm-outline-groups">
        {modules.map((m) => (
          <div className="dm-mod-group" key={m.title}>
            <div className="dm-mod-title">{m.title}</div>
            {m.lessons.map((l) => {
              const isDone = completed.includes(l.id);
              const isCurrent = l.id === active.id;
              return (
                <button
                  type="button"
                  key={l.id}
                  onClick={() => {
                    setActiveId(l.id);
                    setCardIdx(allLessons.indexOf(l));
                    setRevealed(false);
                    setDrawerOpen(false);
                  }}
                  aria-current={isCurrent ? "true" : undefined}
                  className={"dm-lesson-btn" + (isCurrent ? " is-active" : "")}
                >
                  {isCurrent && (
                    <motion.span
                      layoutId="dm-lesson-active-bar"
                      className="dm-lesson-active-bg"
                      transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                      aria-hidden="true"
                    />
                  )}
                  <span className="dm-lesson-icon" aria-hidden="true">
                    {isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--green)]" />
                    ) : (
                      <Circle className="w-4 h-4 opacity-45" />
                    )}
                  </span>
                  <span className="dm-lesson-label grow truncate">{l.title}</span>
                  <small className="dm-lesson-dur font-mono tabular">{l.duration}</small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );

  return (
    <div
      className="dm-shell"
      style={{ ["--dm-subject-accent" as string]: SUBJECT_ACCENTS[subject] }}
    >
      <DemoShutterReveal
        active={revealOnEntry}
        title={navState?.transitionTitle || courseNames[subject]}
        subjectLabel={navState?.transitionSubject || subjects[subject]}
        accent={SUBJECT_ACCENTS[subject]}
      />

      <div inert={drawerOpen} className="dm-banner" role="status">
        <span className="dm-banner-text">
          <strong>Interactive demo</strong> · Temporary changes only—nothing is saved to an account.
        </span>
        <Link
          to={signedIn ? "/courses/import?method=playlist" : "/signup?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist"}
          className="dm-banner-link"
        >
          {signedIn ? "Import your own playlist →" : "Save your own courses free →"}
        </Link>
      </div>

      <header inert={drawerOpen} className="dm-topbar">
        <div className="dm-topbar-left">
          <Link to="/welcome" aria-label="Currio home" className="shrink-0">
            <Logo />
          </Link>
          <Link to="/welcome" className="dm-back-link">
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Overview</span>
          </Link>
        </div>

        <div className="dm-subject-bar" role="group" aria-label="Switch demo subject">
          {(Object.keys(subjects) as Subject[]).map((key) => {
            const isCurrent = key === subject;
            const Icon = SUBJECT_ICONS[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={isCurrent}
                onClick={() => switchSubject(key)}
                className="dm-subject-btn"
              >
                {isCurrent && (
                  <motion.span
                    layoutId="demo-subject-glider"
                    transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                    className="dm-subject-bg"
                    aria-hidden="true"
                  />
                )}
                <span className="dm-subject-inner">
                  <Icon
                    className="w-3.5 h-3.5 shrink-0"
                    style={isCurrent ? { color: SUBJECT_ACCENTS[key] } : undefined}
                    aria-hidden="true"
                  />
                  <span>{subjects[key]}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="dm-topbar-right">
          {!organizing && (
            <>
              <Button
                variant="secondary"
                className="hidden lg:inline-flex"
                onClick={() => setOrganizing(true)}
              >
                <ListChecks />
                Organize playlist
              </Button>
              <Button
                variant="ghost"
                title="Reset demo state"
                aria-label="Reset preview"
                onClick={handleReset}
              >
                {resetDone ? <Check className="text-[var(--green)]" /> : <RotateCcw />}
              </Button>
            </>
          )}
          <Theme />
          <Button asChild>
            <Link to={signedIn ? "/" : "/signup?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist"}>
              {signedIn ? "Workspace" : "Get started"}
            </Link>
          </Button>
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {organizing ? (
          <motion.main
            key="organize-view"
            className="dm-organize-wrap"
            initial={reduced ? false : { opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: reduced ? 0 : 0.22, ease: EASE_CURRIO }}
          >
            <form
              className="dm-organize-layout"
              onSubmit={(e) => {
                e.preventDefault();
                if (!selectedLessons.length || !title.trim()) return;
                setModules([{ title: title.trim(), lessons: selectedLessons }]);
                setCardIdx(0);
                setCompleted([]);
                setActiveId(selectedLessons[0].id);
                setRevealed(false);
                setOrganizing(false);
              }}
            >
              <section className="dm-organize-card">
                <div>
                  <span className="dm-course-kicker">{subjects[subject]}</span>
                  <h1 className="dm-organize-title">Organize sample playlist</h1>
                  <p className="dm-organize-copy">
                    Choose the lessons you want to keep and reorder them into a clean module.
                  </p>
                </div>

                <label className="dm-field-label">
                  Module title
                  <input
                    value={title}
                    required
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>

                <div className="dm-org-toolbar">
                  <div className="dm-org-stats tabular">
                    <NumberFlow value={selectedLessons.length} /> of {orgList.length} selected ·{" "}
                    <span className="font-mono">{formatTotal(selectedSeconds)}</span>
                  </div>
                  <div className="dm-org-quick">
                    <button
                      type="button"
                      className="dm-inline-btn"
                      onClick={() => setSelected(orgList.map((l) => l.id))}
                    >
                      Select all
                    </button>
                    <button
                      type="button"
                      className="dm-inline-btn"
                      onClick={() => setOrgList(sample)}
                    >
                      Reset order
                    </button>
                  </div>
                </div>

                <div className="stack !gap-2">
                  {orgList.map((l, idx) => {
                    const isChecked = selected.includes(l.id);
                    return (
                      <motion.div
                        layout={!reduced}
                        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                        className={"dm-org-row" + (!isChecked ? " is-muted" : "")}
                        key={l.id}
                      >
                        <label className="row grow min-w-0 cursor-pointer">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={(checked) =>
                              setSelected((prev) =>
                                checked
                                  ? [...new Set([...prev, l.id])]
                                  : prev.filter((id) => id !== l.id),
                              )
                            }
                          />
                          <span className="dm-org-index font-mono tabular">
                            {String(idx + 1).padStart(2, "0")}
                          </span>
                          <span className="grow text-sm font-medium truncate">
                            {l.title}
                          </span>
                        </label>
                        <small className="font-mono tabular shrink-0">{l.duration}</small>
                        <div className="row !gap-0.5 shrink-0">
                          <button
                            type="button"
                            className="dm-order-btn"
                            aria-label={`Move ${l.title} up`}
                            disabled={idx === 0}
                            onClick={() => moveOrgItem(idx, -1)}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            className="dm-order-btn"
                            aria-label={`Move ${l.title} down`}
                            disabled={idx === orgList.length - 1}
                            onClick={() => moveOrgItem(idx, 1)}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>

                <div className="row wrap !gap-2.5 pt-1">
                  <Button disabled={!selectedLessons.length || !title.trim()}>
                    Build module and open first lesson
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setOrganizing(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </section>

              <aside className="dm-organize-preview" aria-label="Live module preview">
                <div className="dm-preview-head">
                  <span className="dm-course-kicker">Resulting syllabus</span>
                  <h2>{title.trim() || "Untitled module"}</h2>
                  <p className="dm-preview-meta tabular">
                    {selectedLessons.length} lesson{selectedLessons.length === 1 ? "" : "s"} ·{" "}
                    {formatTotal(selectedSeconds)} total
                  </p>
                </div>
                <div className="dm-preview-list">
                  {selectedLessons.length === 0 ? (
                    <p className="dm-preview-empty">
                      Select at least one lesson on the left to build your module.
                    </p>
                  ) : (
                    selectedLessons.map((l, idx) => (
                      <motion.div
                        layout={!reduced}
                        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                        key={l.id}
                        className="dm-preview-row"
                      >
                        <span className="dm-preview-idx font-mono tabular">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="truncate grow text-sm">{l.title}</span>
                        <small className="font-mono tabular muted">{l.duration}</small>
                      </motion.div>
                    ))
                  )}
                </div>
              </aside>
            </form>
          </motion.main>
        ) : (
          <motion.main
            key="room-view"
            className={"dm-room" + (drawerOpen ? " is-drawer-open" : "")}
            initial={reduced ? false : { opacity: 0.92 }}
            animate={{ opacity: 1 }}
            exit={reduced ? undefined : { opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.18, ease: EASE_CURRIO }}
          >
            {drawerOpen && (
              <button
                type="button"
                className="dm-drawer-scrim"
                aria-label="Close lessons drawer"
                onClick={() => setDrawerOpen(false)}
              />
            )}

            {/* Desktop sidebar / Mobile slide-over drawer */}
            <aside id="demo-curriculum" className="dm-outline fx-edge-scroll" aria-label="Course curriculum">
              {outlineContent}
            </aside>

            {/* Center Cinema / Interactive Subject Lab */}
            <section inert={drawerOpen} className="dm-stage">
              <h1 className="dm-course-title dm-mobile-title">{courseNames[subject]}</h1>
              <div className="dm-mobile-bar">
                <Button
                  type="button"
                  variant="secondary"
                  ref={lessonsTrigger}
                  aria-expanded={drawerOpen}
                  aria-controls="demo-curriculum"
                  onClick={() => setDrawerOpen(true)}
                  className="!min-h-[36px] !text-xs"
                >
                  <PanelLeft className="w-3.5 h-3.5" />
                  Lessons ({allLessons.length})
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setOrganizing(true)}
                  className="!min-h-[36px] !text-xs"
                >
                  <ListChecks className="w-3.5 h-3.5" />
                  Organize
                </Button>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={active.id}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, y: -6 }}
                  transition={{ duration: reduced ? 0 : 0.22, ease: EASE_CURRIO }}
                  className="dm-stage-animated"
                >
                  <div className="dm-media-frame">
                    {active.code ? (
                      <div className="dm-code-frame">
                        <div className="dm-code-head">
                          <div className="dm-code-file">
                            <FileCode2 className="w-3.5 h-3.5 text-[#93b8ff]" aria-hidden="true" />
                            <span>{active.file || "lesson.py"}</span>
                          </div>
                          <div className="dm-code-actions">
                            <button
                              type="button"
                              className="dm-code-run"
                              aria-pressed={isOutputOpen}
                              onClick={() =>
                                setOutputShownFor((prev) => ({
                                  ...prev,
                                  [active.id]: !prev[active.id],
                                }))
                              }
                            >
                              <Play className="w-3 h-3" aria-hidden="true" />
                              {isOutputOpen ? "Hide output" : "Run preview"}
                            </button>
                            <CopyConfirmButton
                              className="dm-code-copy"
                              onCopy={() => copySafe(active.code)}
                              label="Copy"
                              copiedLabel="Copied"
                            />
                          </div>
                        </div>
                        <pre>
                          <code>
                            {active.code.split("\n").map((line, i) => (
                              <span className="dm-code-line" key={i}>
                                <span className="dm-code-ln" aria-hidden="true">
                                  {i + 1}
                                </span>
                                <span className="dm-code-src">
                                  {highlightPythonLine(line)}
                                </span>
                              </span>
                            ))}
                          </code>
                        </pre>
                        <AnimatePresence initial={false}>
                          {isOutputOpen && (
                            <motion.div
                              className="dm-code-output"
                              initial={reduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: "auto" }}
                              exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                              transition={{ duration: reduced ? 0 : 0.18, ease: EASE_CURRIO }}
                            >
                              <div className="dm-code-output-inner">
                                <span className="dm-code-output-label">Sample output</span>
                                <code>{SAMPLE_OUTPUTS[active.id] || "Done"}</code>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ) : (
                      <Scene key={active.id} subject={subject} lesson={active} />
                    )}
                  </div>

                  <div className="dm-stage-head">
                    <div className="min-w-0">
                      <small className="dm-lesson-meta font-mono tabular">
                        Lesson {activeIdx + 1} of {allLessons.length} · {active.duration} ·{" "}
                        {active.timestamp}
                      </small>
                      <h2 className="mt-1">{active.title}</h2>
                    </div>
                    <Button
                      variant={completed.includes(active.id) ? "secondary" : "default"}
                      onClick={() => toggleComplete(active.id)}
                    >
                      <CheckCircle2 />
                      {completed.includes(active.id) ? "Completed" : "Mark complete"}
                    </Button>
                  </div>

                  <div className="dm-lesson-summary">
                    <div className="dm-summary-block">
                      <span className="dm-summary-label">Key takeaway</span>
                      <p>{active.note}</p>
                    </div>
                    {active.practice && (
                      <div className="dm-summary-block">
                        <span className="dm-summary-label">Try it yourself</span>
                        <p>{active.practice}</p>
                      </div>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>

              <div className="dm-stage-nav">
                <Button
                  variant="secondary"
                  disabled={activeIdx <= 0}
                  onClick={() => {
                    const prev = allLessons[activeIdx - 1];
                    if (prev) {
                      setActiveId(prev.id);
                      setCardIdx(activeIdx - 1);
                      setRevealed(false);
                    }
                  }}
                >
                  <ArrowLeft />
                  Previous
                  <kbd className="dm-kbd" aria-hidden="true">
                    ←
                  </kbd>
                </Button>
                <span className="dm-step-counter font-mono tabular">
                  <NumberFlow value={activeIdx + 1} /> / {allLessons.length}
                </span>
                <Button
                  variant="secondary"
                  disabled={activeIdx >= allLessons.length - 1}
                  onClick={() => {
                    const next = allLessons[activeIdx + 1];
                    if (next) {
                      setActiveId(next.id);
                      setCardIdx(activeIdx + 1);
                      setRevealed(false);
                    }
                  }}
                >
                  Next lesson
                  <ArrowRight />
                  <kbd className="dm-kbd" aria-hidden="true">
                    →
                  </kbd>
                </Button>
              </div>
            </section>

            {/* Right Companion Dock */}
            <aside inert={drawerOpen} className="dm-companion fx-edge-scroll" aria-label="Lesson companion tools">
              <ExpandableTabs
                layoutId="demo-companion-tab-bg"
                ariaLabel="Lesson companion tools"
                value={companionTab}
                onChange={setCompanionTab}
                items={[
                  { id: "note", label: "Note", icon: NotebookPen },
                  { id: "card", label: "Flashcard", icon: Layers },
                  { id: "practice", label: "Prompt", icon: Code2 },
                ]}
              />

              <AnimatePresence mode="wait" initial={false}>
                {companionTab === "note" && (
                  <motion.div
                    key="tab-note"
                    role="tabpanel"
                    className="dm-companion-panel"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: reduced ? 0 : 0.16, ease: EASE_CURRIO }}
                  >
                    <div className="dm-companion-head">
                      <strong>Timestamped note</strong>
                      <span className="font-mono text-xs text-[var(--accent)] tabular">
                        {active.timestamp}
                      </span>
                    </div>
                    <textarea
                      className="dm-note-area"
                      aria-label="Demo lesson note"
                      value={noteValue}
                      onChange={(e) =>
                        setNotesByLesson((prev) => ({
                          ...prev,
                          [active.id]: e.target.value,
                        }))
                      }
                    />
                    <div className="dm-companion-foot">
                      <small className="tabular">
                        <NumberFlow value={noteWords} /> words · Local only
                      </small>
                      <CopyConfirmButton
                        onCopy={() => copySafe(noteValue)}
                        label="Copy"
                        copiedLabel="Copied"
                      />
                    </div>
                  </motion.div>
                )}

                {companionTab === "card" && (
                  <motion.div
                    key="tab-card"
                    role="tabpanel"
                    className="dm-companion-panel"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: reduced ? 0 : 0.16, ease: EASE_CURRIO }}
                  >
                    <div className="dm-companion-head">
                      <strong>Active recall</strong>
                      <small className="font-mono tabular">
                        {(cardIdx % Math.max(1, allLessons.length)) + 1} / {allLessons.length}
                      </small>
                    </div>

                    <div className="dm-deck-stage">
                      <SwipeCardDeck
                        cardKey={card.id}
                        depth={Math.min(3, allLessons.length)}
                        canSwipe
                        exitDir={cardExitDir}
                        onSwipeLeft={() => advanceCard("again")}
                        onSwipeRight={() => advanceCard("good")}
                      >
                        <FlipCard
                          flipped={revealed}
                          onToggle={() => setRevealed((v) => !v)}
                          className="cursor-pointer"
                          front={
                            <div className="dm-card-face">
                              <div className="flex items-center justify-between">
                                <small>Prompt</small>
                                <RotateCw className="w-3.5 h-3.5 opacity-60" />
                              </div>
                              <p className="text-sm font-medium text-[var(--text)] leading-relaxed">
                                {card.question}
                              </p>
                              <small>Tap to flip · Swipe to advance</small>
                            </div>
                          }
                          back={
                            <div className="dm-card-face is-back">
                              <div className="flex items-center justify-between">
                                <small className="text-[var(--accent)]">Answer</small>
                                <RotateCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                              </div>
                              <p className="text-sm text-[var(--text)] leading-relaxed">
                                {card.note}
                              </p>
                              <small>Tap to flip back</small>
                            </div>
                          }
                        />
                      </SwipeCardDeck>
                    </div>

                    <div className="row wrap !gap-2">
                      <Button
                        variant="secondary"
                        onClick={() => setRevealed((v) => !v)}
                      >
                        {revealed ? "Hide answer" : "Show answer"}
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => advanceCard("again")}
                      >
                        Again
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => advanceCard("good")}
                      >
                        Got it
                        <ArrowRight />
                      </Button>
                    </div>

                    {reviewedCount > 0 && (
                      <small className="dm-session-stat tabular">
                        <NumberFlow value={reviewedCount} /> reviewed this session
                        {revisitCount > 0 ? ` · ${revisitCount} to revisit` : ""}
                      </small>
                    )}
                  </motion.div>
                )}

                {companionTab === "practice" && (
                  <motion.div
                    key="tab-practice"
                    role="tabpanel"
                    className="dm-companion-panel"
                    initial={reduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: reduced ? 0 : 0.16, ease: EASE_CURRIO }}
                  >
                    <div className="dm-companion-head">
                      <strong>Lesson exercise</strong>
                      <small className="font-mono tabular">{active.timestamp}</small>
                    </div>
                    <p className="text-sm text-[var(--muted)] leading-relaxed m-0">
                      {active.practice ||
                        "Summarize the main takeaway in two sentences and link it back to the timestamp above."}
                    </p>
                    <textarea
                      className="dm-note-area dm-draft-area"
                      aria-label="Practice draft"
                      placeholder="Write a quick draft response here…"
                      value={draftValue}
                      onChange={(e) =>
                        setDraftsByLesson((prev) => ({
                          ...prev,
                          [active.id]: e.target.value,
                        }))
                      }
                    />
                    <div className="row wrap !gap-2">
                      <Button
                        variant="secondary"
                        disabled={!draftValue.trim()}
                        onClick={() => {
                          const appended = `${noteValue.trim()}\n\nPractice (${active.timestamp}):\n${draftValue.trim()}`;
                          setNotesByLesson((prev) => ({
                            ...prev,
                            [active.id]: appended,
                          }));
                          setDraftsByLesson((prev) => ({
                            ...prev,
                            [active.id]: "",
                          }));
                          setCompanionTab("note");
                        }}
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send to Notes
                      </Button>
                      <Button
                        variant="ghost"
                        onClick={() => setCompanionTab("note")}
                      >
                        Open Notes
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </aside>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
}
