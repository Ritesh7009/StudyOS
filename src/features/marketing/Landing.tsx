import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from "motion/react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Command,
  FileCode2,
  Layers,
  Link2,
  Menu,
  NotebookPen,
  Pause,
  Play,
  PlayCircle,
  RotateCw,
  Route,
  Timer,
  X,
} from "lucide-react";
import heroStudioDesk from "../../assets/images/hero_studio_desk_1798464866688.webp";
import pythonMacro from "../../assets/images/course_cover_python_1798464870647.webp";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import {
  EASE_CURRIO,
  FlipCard,
  ProgressRing,
  RevealSection,
  SPRING_SNAPPY,
  TiltStage,
} from "../../components/ui/Motion";
import {
  ProgressBar,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/primitives";
import {
  Magnetic,
  ScrollProgress,
  StripeGuides,
} from "../../components/ui/effects";
import { useAuth } from "../../services/api";
import LegalModal, { type LegalTopic } from "./LegalModal";
import { courseNames, courses, subjects, type Subject } from "./sample";
import { Scene } from "./Scene";
import "./landing.css";

function CodeSample({ code }: { code: string }) {
  return (
    <pre className="lp-code">
      <code>
        {code.split("\n").map((line, index) => (
          <span className="lp-code-line" key={index}>
            <span aria-hidden="true">{index + 1}</span>
            <span>
              {line
                .split(
                  /(f?"[^"]*"|\b(?:def|return|with|as|import|for|in|yield|print|open|range|next|class|assert)\b)/g,
                )
                .map((token, i) =>
                  i % 2 === 0 ? (
                    token
                  ) : (
                    <span
                      key={i}
                      className={token.includes('"') ? "literal" : "keyword"}
                    >
                      {token}
                    </span>
                  ),
                )}
            </span>
          </span>
        ))}
      </code>
    </pre>
  );
}

const CHAOS_TABS = [
  { label: "Watch Later · Part 7 of 19 (untracked)", meta: "42:10" },
  { label: "notes-final-v2.md (tab #14)", meta: "Markdown" },
  { label: "Duplicate intro clip — youtu.be/...", meta: "18:04" },
  { label: "Random article bookmark — lost link", meta: "12 min read" },
];

const MINI_HEATMAP = [
  0, 1, 2, 1, 0, 2, 3,
  1, 2, 3, 2, 1, 0, 2,
  2, 3, 4, 2, 2, 1, 3,
  1, 0, 2, 3, 4, 3, 2,
  3, 2, 1, 3, 3, 4, 2,
  2, 4, 3, 2, 1, 2, 3,
  0, 2, 3, 4, 3, 2, 1,
  1, 3, 4, 3, 2, 3, 4,
  2, 1, 2, 3, 4, 3, 2,
  3, 2, 4, 4, 2, 1, 3,
  2, 3, 3, 2, 3, 4, 4,
  1, 2, 3, 4, 3, 2, 3,
];

const FAQ_ITEMS = [
  {
    q: "Is Currio free to use?",
    a: "Yes. Currio is free with no mandatory subscriptions, no paywalled courses, and no forced AI add-ons.",
  },
  {
    q: "Where are my courses, notes, and flashcards stored?",
    a: "Everything you create is saved in your private, owner-scoped account. Nobody else can access your courses, progress, notes, or practice drafts.",
  },
  {
    q: "How does YouTube playlist importing work?",
    a: "Paste a public playlist or video URL. Currio fetches titles, durations, and thumbnails on demand through its server proxy, then lets you trim duplicates and organize modules before saving.",
  },
  {
    q: "Can I export my work anytime?",
    a: "Yes. Export full workspace backups as JSON, notes as Markdown, flashcards as CSV, and study schedules as .ics calendar files.",
  },
];

function formatClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function Landing() {
  const signedIn = useAuth((s) => Boolean(s.user));
  const reduced = useReducedMotion();
  const [legal, setLegal] = useState<LegalTopic | null>(null);
  const [subject, setSubject] = useState<Subject>("editing");
  const lessons = courses[subject][0].lessons;
  const allLessons = courses[subject].flatMap((m) => m.lessons);
  const [index, select] = useState(0);
  const [completedIds, setCompletedIds] = useState<string[]>([]);
  const [excludedIds, setExcludedIds] = useState<string[]>([]);
  const [roomTab, setRoomTab] = useState<"watch" | "practice" | "revise">("practice");
  const [deckIdx, setDeckIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [doneBlocks, setDoneBlocks] = useState<number[]>([0]);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSec, setTimerSec] = useState(14 * 60 + 20);
  const [mobileMenu, setMobileMenu] = useState(false);

  const lesson = lessons[index] || lessons[0];
  const card = allLessons[deckIdx % allLessons.length] || lesson;
  const demo = "/demo?subject=" + subject + "&lesson=" + lesson.id;
  const workspaceHref = signedIn ? "/" : "/login";
  const importHref = signedIn
    ? "/courses/import?method=playlist"
    : "/signup?next=" + encodeURIComponent("/courses/import?method=playlist");

  const completedInModule = lessons.filter((l) => completedIds.includes(l.id)).length;
  const progressPct = useMemo(
    () => (lessons.length ? Math.round((completedInModule / lessons.length) * 100) : 0),
    [completedInModule, lessons.length],
  );
  const keptLessons = lessons.filter((l) => !excludedIds.includes(l.id));

  function toggleSampleComplete(id: string) {
    setCompletedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function handleSelectSubject(key: Subject) {
    setSubject(key);
    select(0);
    setExcludedIds([]);
    setDeckIdx(0);
    setFlipped(false);
  }

  const scheduleItems = useMemo(
    () => [
      { time: "09:00", title: allLessons[0]?.title || "Foundations", min: 20, kind: "Lesson" },
      { time: "09:30", title: allLessons[1]?.title || "Core techniques", min: 25, kind: "Study" },
      { time: "10:00", title: "Due flashcard review", min: 15, kind: "Revision" },
    ],
    [allLessons],
  );
  const scheduledTotal = scheduleItems.reduce((a, b) => a + b.min, 0);
  const doneMinutes = scheduleItems.reduce(
    (a, b, idx) => a + (doneBlocks.includes(idx) ? b.min : 0),
    0,
  );

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setTimerSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Scroll-linked CSS 3D perspective unfold on hero showcase
  const stageRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: heroProgress } = useScroll({
    target: stageRef,
    offset: ["start end", "center center"],
  });
  const stageRotateX = useTransform(heroProgress, [0, 1], [14, 0]);
  const stageScale = useTransform(heroProgress, [0, 1], [0.94, 1]);
  const stageY = useTransform(heroProgress, [0, 1], [42, 0]);
  const floatLeftY = useTransform(heroProgress, [0, 1], [28, -8]);
  const floatRightY = useTransform(heroProgress, [0, 1], [-18, 6]);

  // Scroll-linked parallax on the full-bleed comparison band
  const compareRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress: compareProgress } = useScroll({
    target: compareRef,
    offset: ["start end", "center center"],
  });
  const beforeRotateY = useTransform(compareProgress, [0, 1], [10, 4]);
  const afterRotateY = useTransform(compareProgress, [0, 1], [-10, -2]);

  function handleRateCard() {
    setFlipped(false);
    window.setTimeout(() => setDeckIdx((i) => (i + 1) % allLessons.length), 140);
  }

  return (
    <div className="lp-root">
      <ScrollProgress />
      <a className="lp-skip" href="#main-content">
        Skip to content
      </a>

      {/* Strict 3-zone Top Bar Contract */}
      <header className="lp-header">
        <div className="lp-header-inner">
          <Link to="/welcome" aria-label="Currio home" className="shrink-0 whitespace-nowrap">
            <Logo />
          </Link>

          <nav aria-label="Landing navigation" className="lp-nav-links">
            <a href="#preview" className="fx-css-link">Preview</a>
            <a href="#workflow" className="fx-css-link">Workflow</a>
            <a href="#rooms" className="fx-css-link">Workspace</a>
            <a href="#faq" className="fx-css-link">FAQ</a>
          </nav>

          <div className="lp-header-actions">
            <Theme />
            {!signedIn && (
              <Link to="/login" className="lp-nav-signin whitespace-nowrap shrink-0">
                Sign in
              </Link>
            )}
            <Button asChild className="whitespace-nowrap shrink-0">
              <Link to={signedIn ? workspaceHref : importHref}>
                {signedIn ? "Open workspace" : "Import a playlist"}
              </Link>
            </Button>
            <button
              type="button"
              className="lp-mobile-toggle"
              aria-label={mobileMenu ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenu}
              onClick={() => setMobileMenu((v) => !v)}
            >
              {mobileMenu ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {mobileMenu && (
            <motion.nav
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16, ease: EASE_CURRIO }}
              className="lp-mobile-nav"
              aria-label="Mobile landing navigation"
            >
              <a href="#preview" onClick={() => setMobileMenu(false)}>Preview</a>
              <a href="#workflow" onClick={() => setMobileMenu(false)}>Workflow</a>
              <a href="#rooms" onClick={() => setMobileMenu(false)}>Workspace</a>
              <a href="#faq" onClick={() => setMobileMenu(false)}>FAQ</a>
              {!signedIn && (
                <Link to="/login" onClick={() => setMobileMenu(false)}>Sign in</Link>
              )}
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <main id="main-content" tabIndex={-1}>
        {/* ── Full-bleed Atmospheric Hero ──────────────────────────────────── */}
        <section className="lp-hero">
          <div className="lp-hero-media" aria-hidden="true">
            <img src={heroStudioDesk} alt="" referrerPolicy="no-referrer" />
            <div className="lp-hero-scrim" />
          </div>
          <StripeGuides />

          <div className="lp-hero-inner relative z-10">
            <motion.h1
              initial={reduced ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, ease: EASE_CURRIO }}
            >
              Turn a YouTube playlist into a course{" "}
              <em>you can finish.</em>
            </motion.h1>
            <motion.p
              className="lp-hero-copy"
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.06, ease: EASE_CURRIO }}
            >
              Choose the lessons you need, take notes as you watch, and pick up
              where you left off.
            </motion.p>
            <motion.div
              className="lp-hero-ctas"
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.1, ease: EASE_CURRIO }}
            >
              <Magnetic>
                <Button asChild className="lp-cta-primary">
                  <Link to={importHref}>
                    Import a playlist
                    <ArrowRight />
                  </Link>
                </Button>
              </Magnetic>
              <Link to={demo} className="lp-cta-secondary">
                <PlayCircle />
                Try a sample course
              </Link>
            </motion.div>

            {/* Subject switcher with Motion spring indicator */}
            <div
              className="lp-subject-switch"
              role="group"
              aria-label="Preview a sample course"
            >
              {(Object.keys(subjects) as Subject[]).map((key) => {
                const active = key === subject;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectSubject(key)}
                  >
                    {active && (
                      <motion.span
                        layoutId="lp-subject-active"
                        className="lp-subject-glider"
                        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10">{subjects[key]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── Pure CSS 3D Perspective Spatial Showcase ───────────────────── */}
          <div id="preview" className="lp-stage-wrap" ref={stageRef}>
            <div className="lp-stage-ambient" aria-hidden="true" />
            <motion.div
              className="lp-stage-motion"
              style={
                reduced
                  ? undefined
                  : {
                      rotateX: stageRotateX,
                      scale: stageScale,
                      y: stageY,
                      transformPerspective: 1600,
                      transformOrigin: "center bottom",
                    }
              }
            >
              <TiltStage maxRotate={0} glare={false} perspective={1600} className="lp-tilt-shell">
                {/* Floating foreground plane 1: Interactive Demo Study Timer */}
                <motion.div
                  className="lp-float-plane lp-float-left"
                  style={reduced ? undefined : { y: floatLeftY }}
                >
                  <ProgressRing value={progressPct} size={38} stroke={3.5} label="Course progress">
                    <span className="text-[10px] font-mono">{progressPct}%</span>
                  </ProgressRing>
                  <div className="min-w-0">
                    <strong className="text-xs block leading-tight text-[var(--text)]">
                      Focus timer
                    </strong>
                    <span className="font-mono text-xs tabular text-[var(--accent)]">
                      {formatClock(timerSec)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="lp-timer-btn"
                    aria-label={timerRunning ? "Pause sample timer" : "Start sample timer"}
                    onClick={() => setTimerRunning((v) => !v)}
                  >
                    {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                </motion.div>

                {/* Floating foreground plane 2: Note -> Flashcard */}
                <motion.div
                  className="lp-float-plane lp-float-right"
                  style={reduced ? undefined : { y: floatRightY }}
                >
                  <span className="lp-float-icon" aria-hidden="true">
                    <Layers className="w-4 h-4" />
                  </span>
                  <div>
                    <strong className="text-xs block leading-tight text-[var(--text)]">
                      Saved to revision deck
                    </strong>
                    <span className="text-[11px] tabular text-[var(--muted)]">
                      Timestamp {lesson.timestamp} · Spaced repetition
                    </span>
                  </div>
                </motion.div>

                {/* Main 3-pane workspace frame */}
                <section className="lp-workspace-frame" aria-label={courseNames[subject]}>
                  <header className="lp-frame-bar">
                    <div className="lp-frame-controls" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="lp-frame-title">
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>{courseNames[subject]}</span>
                    </div>
                    <div className="lp-frame-progress">
                      <span className="font-mono text-[11px] tabular">{progressPct}%</span>
                      <div className="lp-frame-track">
                        <span style={{ width: progressPct + "%" }} />
                      </div>
                    </div>
                  </header>

                  <div className="lp-frame-body">
                    {/* Sidebar outline */}
                    <aside className="lp-frame-outline" aria-label="Sample lessons">
                      <div className="lp-frame-label">
                        <span>Module 1</span>
                        <span className="tabular">{lessons.length} lessons</span>
                      </div>
                      {lessons.map((item, i) => {
                        const active = i === index;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            aria-pressed={active}
                            className={"lp-outline-item" + (active ? " is-active" : "")}
                            onClick={() => {
                              select(i);
                              setDeckIdx(i);
                              setFlipped(false);
                            }}
                          >
                            {active ? (
                              <PlayCircle className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                            ) : (
                              <Circle className="w-4 h-4 shrink-0 opacity-50" />
                            )}
                            <span className="truncate grow text-left">{item.title}</span>
                            <small className="font-mono tabular">{item.duration}</small>
                          </button>
                        );
                      })}
                    </aside>

                    {/* Center media / code */}
                    <div className="lp-frame-stage" aria-live="polite">
                      <AnimatePresence mode="wait">
                        <motion.div
                          key={subject + "-" + lesson.id}
                          className="lp-frame-media"
                          initial={reduced ? false : { opacity: 0.35, scale: 0.99 }}
                          animate={{ opacity: 1, scale: 1, pointerEvents: "auto" }}
                          exit={reduced ? { opacity: 0, pointerEvents: "none" } : { opacity: 0.35, scale: 0.99, pointerEvents: "none" }}
                          transition={{ duration: reduced ? 0 : 0.22, ease: EASE_CURRIO }}
                        >
                          {lesson.code ? (
                            <div className="lp-editor-box">
                              <div className="lp-editor-head">
                                <FileCode2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                                <span>{lesson.file || "lesson.py"}</span>
                              </div>
                              <CodeSample code={lesson.code} />
                            </div>
                          ) : (
                            <Scene subject={subject} lesson={lesson} />
                          )}
                        </motion.div>
                      </AnimatePresence>
                    </div>

                    {/* Right companion note */}
                    <aside className="lp-frame-note">
                      <div className="lp-frame-label">
                        <span className="inline-flex items-center gap-1.5">
                          <NotebookPen className="w-3.5 h-3.5 text-[var(--accent)]" />
                          Lesson note
                        </span>
                        <time className="font-mono text-[var(--accent)]">{lesson.timestamp}</time>
                      </div>
                      <div className="lp-note-body">
                        <AnimatePresence mode="wait">
                          <motion.p
                            key={subject + "-" + lesson.id + "-copy"}
                            initial={reduced ? false : { opacity: 0, y: 6 }}
                            animate={{ opacity: 1, y: 0, pointerEvents: "auto" }}
                            exit={reduced ? { opacity: 0, pointerEvents: "none" } : { opacity: 0, y: -4, pointerEvents: "none" }}
                            transition={{ duration: reduced ? 0 : 0.18, ease: EASE_CURRIO }}
                          >
                            {lesson.note}
                          </motion.p>
                        </AnimatePresence>
                        <Link to={demo} className="lp-inline-cta">
                          Open in demo workspace <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </aside>
                  </div>

                  <footer className="lp-frame-foot">
                    <div className="row wrap !gap-3">
                      <span className="text-xs font-mono tabular text-[var(--accent)]">
                        Lesson {index + 1} of {lessons.length}
                      </span>
                      <span className="text-xs text-[var(--muted)]">
                        {lessons[index].title} · {lessons[index].duration}
                      </span>
                      <button
                        type="button"
                        aria-pressed={completedIds.includes(lesson.id)}
                        className="lp-complete-pill"
                        onClick={() => toggleSampleComplete(lesson.id)}
                      >
                        {completedIds.includes(lesson.id) ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--green)]" />
                        ) : (
                          <Circle className="w-3.5 h-3.5 opacity-70" />
                        )}
                        {completedIds.includes(lesson.id) ? "Completed" : "Mark complete"}
                      </button>
                    </div>
                    {index < lessons.length - 1 ? (
                      <button
                        type="button"
                        className="lp-inline-cta"
                        onClick={() => {
                          select(index + 1);
                          setDeckIdx(index + 1);
                          setFlipped(false);
                        }}
                      >
                        Up next: {lessons[index + 1].title}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <Link to={demo} className="lp-inline-cta">
                        Open lesson {index + 1} in demo
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    )}
                  </footer>
                </section>
              </TiltStage>
            </motion.div>
          </div>
        </section>

        {/* ── Band 1: 3D Angled Before -> After Transformation ─────────────── */}
        <section id="workflow" className="lp-section">
          <RevealSection className="lp-section-head">
            <p className="lp-kicker">01. Curriculum clarity</p>
            <h2>From messy tabs to one calm syllabus.</h2>
            <p>
              Stop hunting for where you left off across bookmarks, watch-later
              queues, and loose note files. Keep only what matters in clean,
              ordered modules.
            </p>
          </RevealSection>

          <div className="lp-compare-perspective" ref={compareRef}>
            <motion.div
              className="lp-compare-panel is-before"
              style={reduced ? undefined : { rotateY: beforeRotateY }}
            >
              <div className="lp-compare-bar">
                <span>Before Currio</span>
                <small className="tabular">4 unlinked sources</small>
              </div>
              <div className="lp-chaos-stack">
                {CHAOS_TABS.map((item) => (
                  <div className="lp-chaos-row" key={item.label}>
                    <Link2 className="w-3.5 h-3.5 shrink-0 opacity-60" />
                    <span className="truncate grow">{item.label}</span>
                    <small className="font-mono tabular">{item.meta}</small>
                  </div>
                ))}
              </div>
            </motion.div>

            <div className="lp-compare-bridge" aria-hidden="true">
              <ArrowRight className="w-4 h-4" />
            </div>

            <motion.div
              className="lp-compare-panel is-after"
              style={reduced ? undefined : { rotateY: afterRotateY }}
            >
              <div className="lp-compare-bar">
                <span className="text-[var(--accent)]">Inside Currio</span>
                <div className="row !gap-2">
                  <small className="tabular">
                    {keptLessons.length} of {lessons.length} lessons kept
                  </small>
                  {excludedIds.length > 0 && (
                    <button
                      type="button"
                      className="link text-xs"
                      onClick={() => setExcludedIds([])}
                    >
                      Restore all
                    </button>
                  )}
                </div>
              </div>
              <div className="lp-ordered-list">
                {lessons.map((item, i) => {
                  const removed = excludedIds.includes(item.id);
                  return (
                    <div
                      key={item.id}
                      className={"lp-ordered-row" + (removed ? " opacity-45" : "")}
                    >
                      <button
                        type="button"
                        aria-pressed={!removed}
                        aria-label={removed ? `Restore ${item.title}` : `Remove ${item.title}`}
                        className="lp-keep-toggle"
                        onClick={() =>
                          setExcludedIds((prev) =>
                            removed
                              ? prev.filter((id) => id !== item.id)
                              : prev.length < lessons.length - 1
                                ? [...prev, item.id]
                                : prev,
                          )
                        }
                      >
                        {removed ? (
                          <X className="w-3.5 h-3.5" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-[var(--accent)]" />
                        )}
                      </button>
                      <span className={"grow truncate" + (removed ? " line-through" : "")}>
                        {String(i + 1).padStart(2, "0")}. {item.title}
                      </span>
                      <small className="font-mono tabular">{item.duration}</small>
                    </div>
                  );
                })}
              </div>
              <Link
                to={"/demo?organize=1&subject=" + subject}
                className="lp-inline-cta mt-auto pt-3"
              >
                Organize this {subjects[subject].toLowerCase()} sample{" "}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </motion.div>
          </div>
        </section>

        {/* ── Band 2: Interactive "Three Rooms" Studio Showcase (Radix Tabs) ── */}
        <section id="rooms" className="lp-section">
          <RevealSection className="lp-section-head">
            <p className="lp-kicker">02. Focused study architecture</p>
            <h2>Three rooms, zero distraction.</h2>
            <p>
              Every part of studying lives in a purpose-built space instead of a
              noisy dashboard wall. Switch rooms below to interact directly.
            </p>
          </RevealSection>

          <Tabs
            value={roomTab}
            onValueChange={(v) => setRoomTab(v as "watch" | "practice" | "revise")}
            className="lp-rooms-tabs"
          >
            <div className="flex justify-center mb-7">
              <TabsList variant="segmented" aria-label="Workspace rooms">
                <TabsTrigger value="watch">
                  <PlayCircle className="w-4 h-4" />
                  Watch &amp; capture
                </TabsTrigger>
                <TabsTrigger value="practice">
                  <FileCode2 className="w-4 h-4" />
                  Write &amp; practice
                </TabsTrigger>
                <TabsTrigger value="revise">
                  <Layers className="w-4 h-4" />
                  Plan &amp; remember
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="watch">
              <div className="lp-room-card">
                <div className="lp-room-visual">
                  {lesson.code ? (
                    <div className="lp-room-code-panel">
                      <div className="lp-editor-head">
                        <FileCode2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>{lesson.file || "lesson.py"}</span>
                        <span className="ml-auto font-mono text-[11px] opacity-60">Python</span>
                      </div>
                      <CodeSample code={lesson.code} />
                    </div>
                  ) : (
                    <Scene subject={subject} lesson={lesson} />
                  )}
                </div>
                <div className="lp-room-copy">
                  <h3>{subjects[subject]} lesson room</h3>
                  <p>
                    Resize your syllabus outline and note pane, jump to exact
                    video timestamps with <kbd>#t=</kbd> links, and toggle
                    theater or focus mode with a single keypress.
                  </p>
                  <div className="lp-feature-list">
                    <div>
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                      <span>Timestamped Markdown notes with live preview and autosave</span>
                    </div>
                    <div>
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                      <span>Integrated study stopwatch &amp; focus session logger</span>
                    </div>
                    <div>
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                      <span>Linked resources, bookmarks, and lesson summaries</span>
                    </div>
                  </div>
                  <Link to={demo} className="lp-inline-cta">
                    Open the lesson room <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="practice">
              <div className="lp-room-card">
                <div className="lp-room-visual">
                  {subject === "python" && lesson.code ? (
                    <div className="lp-room-code-panel">
                      <div className="lp-editor-head">
                        <FileCode2 className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>{lesson.file || "exercise.py"}</span>
                        <span className="ml-auto font-mono text-[11px] opacity-60">Python</span>
                      </div>
                      <CodeSample code={lesson.code} />
                    </div>
                  ) : (
                    <Scene subject={subject} lesson={lesson} />
                  )}
                </div>
                <div className="lp-room-copy">
                  <small className="font-mono text-[var(--accent)]">
                    {subjects[subject]} · {lesson.title}
                  </small>
                  <h3>Practice alongside your notes</h3>
                  <p>
                    {lesson.practice ||
                      "Apply the key concept from this lesson in a short, focused exercise."}
                  </p>
                  <div className="lp-feature-list">
                    <div>
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                      <span>
                        {subject === "python"
                          ? "Saved code drafts and historical submission snapshots"
                          : subject === "photo"
                            ? "Field observation prompts paired with your lesson notes"
                            : "Project checklists and edit notes tied to timestamps"}
                      </span>
                    </div>
                    <div>
                      <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
                      <span>From your note at {lesson.timestamp}: {lesson.note}</span>
                    </div>
                  </div>
                  <Link to={demo} className="lp-inline-cta">
                    Try this {subjects[subject].toLowerCase()} exercise{" "}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="revise">
              <div className="lp-room-split-interactive">
                {/* Left: Clickable 3D Flashcard Deck */}
                <div className="lp-interactive-box">
                  <div className="flex items-center justify-between gap-2 mb-4">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[var(--accent)]" />
                      <h3 className="text-base font-semibold">3D active recall deck</h3>
                    </div>
                    <small className="font-mono tabular">
                      {(deckIdx % allLessons.length) + 1} / {allLessons.length}
                    </small>
                  </div>

                  <div className="lp-3d-deck-stage">
                    <span className="lp-stack-sheet sheet-2" aria-hidden="true" />
                    <span className="lp-stack-sheet sheet-1" aria-hidden="true" />
                    <FlipCard
                      flipped={flipped}
                      onToggle={() => setFlipped((v) => !v)}
                      className="lp-stack-front"
                      front={
                        <div className="lp-deck-face">
                          <div className="flex items-center justify-between">
                            <small>
                              {card.title} · {card.timestamp}
                            </small>
                            <RotateCw className="w-3.5 h-3.5 opacity-70" />
                          </div>
                          <strong>{card.question}</strong>
                          <small className="opacity-75">Click card to flip</small>
                        </div>
                      }
                      back={
                        <div className="lp-deck-face is-back">
                          <div className="flex items-center justify-between">
                            <small className="text-[var(--accent)]">From your note</small>
                            <RotateCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                          </div>
                          <p>{card.note}</p>
                          <small className="opacity-75">Rate recall below to advance</small>
                        </div>
                      }
                    />
                  </div>

                  <div className="lp-rate-row">
                    {(["Again", "Hard", "Good", "Easy"] as const).map((label) => (
                      <button
                        key={label}
                        type="button"
                        className="lp-rate-btn"
                        onClick={handleRateCard}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Right: Clickable Daily Study Capacity Planner */}
                <div className="lp-interactive-box">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-[var(--accent)]" />
                      <h3 className="text-base font-semibold">Daily capacity planner</h3>
                    </div>
                    <small className="tabular font-mono">
                      {doneMinutes} of {scheduledTotal} min done
                    </small>
                  </div>
                  <ProgressBar
                    value={doneMinutes}
                    max={scheduledTotal}
                    label="Sample daily progress"
                    height={6}
                    className="mb-4"
                  />
                  <div className="lp-schedule-list">
                    {scheduleItems.map((block, i) => {
                      const isDone = doneBlocks.includes(i);
                      return (
                        <button
                          key={block.time}
                          type="button"
                          aria-pressed={isDone}
                          className={"lp-schedule-row" + (isDone ? " is-done" : "")}
                          onClick={() =>
                            setDoneBlocks((prev) =>
                              prev.includes(i)
                                ? prev.filter((x) => x !== i)
                                : [...prev, i],
                            )
                          }
                        >
                          <span className="lp-check-circle" aria-hidden="true">
                            {isDone && <Check className="w-3 h-3" />}
                          </span>
                          <span className="font-mono text-xs tabular text-[var(--muted)]">
                            {block.time}
                          </span>
                          <span className="grow truncate text-left">{block.title}</span>
                          <small className="tabular">
                            {block.kind} · {block.min}m
                          </small>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-xs text-[var(--muted)] mt-4 flex items-center gap-1.5">
                    <Timer className="w-3.5 h-3.5" />
                    Click any block to test progress updates · Exports to .ics calendar
                  </p>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </section>

        {/* ── Band 3: Full-Width Honest Consistency & Keyboard Craft ───────── */}
        <section className="lp-consistency-band">
          <div className="lp-consistency-bg" aria-hidden="true">
            <img src={pythonMacro} alt="" referrerPolicy="no-referrer" />
            <div className="lp-consistency-scrim" />
          </div>

          <div className="lp-consistency-inner">
            <RevealSection className="lp-consistency-copy">
              <p className="lp-kicker">03. Honest progress tracking</p>
              <h2>Know what you watched, what you planned, and what stays.</h2>
              <p>
                Actual recorded study minutes, upcoming schedule blocks, and
                remaining course estimates stay strictly separated so your
                streaks and analytics always tell the truth.
              </p>
              <div className="lp-metric-row">
                <div>
                  <strong className="font-mono tabular">12 wk</strong>
                  <span>Consistency heatmap</span>
                </div>
                <div>
                  <strong className="font-mono tabular">SR</strong>
                  <span>Spaced repetition</span>
                </div>
                <div>
                  <strong className="font-mono tabular">.ics / .md</strong>
                  <span>Full portable exports</span>
                </div>
              </div>
            </RevealSection>

            <RevealSection delay={0.08} className="lp-heat-panel">
              <div className="flex items-center justify-between gap-2 mb-3">
                <strong className="text-sm font-semibold">Study consistency</strong>
                <small className="tabular">Last 12 weeks</small>
              </div>
              <div className="lp-heat-grid" aria-hidden="true">
                {MINI_HEATMAP.map((lvl, i) => (
                  <span key={i} className={"lp-cell lvl-" + lvl} />
                ))}
              </div>
              <div className="lp-heat-meta">
                <small>Daily logged study minutes</small>
                <div className="lp-heat-legend">
                  <span>Less</span>
                  {[0, 1, 2, 3, 4].map((lvl) => (
                    <span key={lvl} className={"lp-cell lvl-" + lvl} />
                  ))}
                  <span>More</span>
                </div>
              </div>
              <div className="lp-roadmap-strip">
                <Route className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="text-xs text-[var(--muted)]">
                  Sequence multiple courses into learning paths with prerequisites
                  and milestones.
                </span>
              </div>
            </RevealSection>
          </div>
        </section>

        {/* Keyboard Flow Strip */}
        <RevealSection className="lp-keyboard-strip">
          <div className="flex items-center gap-2 shrink-0">
            <Command className="w-4 h-4 text-[var(--accent)]" />
            <strong className="text-sm">Keyboard-first flow</strong>
          </div>
          <div className="lp-keys">
            <span><kbd>⌘K</kbd> Quick jump</span>
            <span><kbd>J</kbd> / <kbd>K</kbd> Next or previous lesson</span>
            <span><kbd>F</kbd> Focus mode</span>
            <span><kbd>Space</kbd> Flip card</span>
            <span><kbd>1–4</kbd> Rate recall</span>
          </div>
        </RevealSection>

        {/* ── FAQ ──────────────────────────────────────────────────────────── */}
        <section id="faq" className="lp-section lp-faq-section">
          <RevealSection className="lp-section-head">
            <h2>Questions &amp; answers</h2>
          </RevealSection>
          <div className="lp-faq-list">
            {FAQ_ITEMS.map((item) => (
              <details key={item.q} className="lp-faq-item">
                <summary>
                  <span>{item.q}</span>
                  <ChevronDown className="w-4 h-4 lp-faq-chevron shrink-0" />
                </summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ── Architectural Closing CTA ────────────────────────────────────── */}
        <RevealSection className="lp-closing">
          <h2>Ready to finish what you start?</h2>
          <p>
            Import your first playlist or explore the full interactive demo with
            zero setup.
          </p>
          <div className="lp-hero-ctas">
            <Button asChild className="lp-cta-primary">
              <Link to={importHref}>
                Import a playlist
                <ArrowRight />
              </Link>
            </Button>
            <Link to={demo} className="lp-cta-secondary">
              <PlayCircle />
              Try a sample course
            </Link>
          </div>
        </RevealSection>
      </main>

      <footer className="lp-footer">
        <Logo />
        <div className="lp-footer-links">
          <button type="button" onClick={() => setLegal("privacy")}>
            Privacy Policy
          </button>
          <button type="button" onClick={() => setLegal("terms")}>
            Terms of Use
          </button>
          <button type="button" onClick={() => setLegal("contact")}>
            Contact &amp; Feedback
          </button>
        </div>
      </footer>

      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </div>
  );
}
