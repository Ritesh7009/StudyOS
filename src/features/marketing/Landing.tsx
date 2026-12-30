import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  Layers,
  LayoutDashboard,
  Maximize,
  Check,
  CheckCircle2,
  Circle,
  Menu,
  Pause,
  Play,
  Sparkles,
  X,
} from "lucide-react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { useAuth } from "../../services/api";
import { Theme } from "../../components/ui/common";
import { FlipCard } from "../../components/ui/Motion";
import KnowledgeMotion from "./KnowledgeMotion";
import LegalModal, { type LegalTopic } from "./LegalModal";
import { ScrollProgress } from "../../components/ui/effects";
import { ExpandOnHoverRail, SpringAccordion } from "../../components/ui/skiper";
import {
  ShowcaseTabProgress,
  StickyCardStack,
  SvgScrollSpine,
  WordRevealText,
} from "../../components/ui/flagship";
import { courses, courseNames, subjects, type Subject } from "./sample";
import editingCover from "../../assets/images/course_cover_editing_1798464870876.webp";
import photoFallback from "../../assets/images/course_cover_photo_1798464870222.webp";
import "./landing.css";

const SUBJECT_ORDER: Subject[] = ["python", "editing", "photo", "math"];

const SHOWCASE_TABS = [
  { id: "workspace", icon: LayoutDashboard, label: "Workspace", tone: "bg-sand" },
  { id: "courses", icon: BookOpen, label: "Courses", tone: "bg-cyan" },
  { id: "planner", icon: CalendarDays, label: "Planner", tone: "bg-peach" },
  { id: "focus", icon: Maximize, label: "Focus", tone: "bg-lavender" },
  { id: "revision", icon: Layers, label: "Plan & remember", tone: "bg-cyan" },
  { id: "analytics", icon: ChartNoAxesColumnIncreasing, label: "Analytics", tone: "bg-sand" },
] as const;

const FAQ_ITEMS = [
  {
    q: "What is Currio?",
    a: "Currio is a calm personal learning workspace that turns scattered videos, articles, and notes into organized courses, practice exercises, flashcards, and a realistic weekly study plan.",
  },
  {
    q: "Can I use my own YouTube playlists?",
    a: "Yes. Paste a YouTube playlist or single video link to preview items, skip duplicates, and group lessons into your own modules. Manual links also work without metadata lookups.",
  },
  {
    q: "Can I study non-programming subjects?",
    a: "Yes. Currio supports anything you learn independently—including photography, video editing, mathematics, languages, design, business, academic coursework, and exam preparation.",
  },
  {
    q: "Can I organize an existing course?",
    a: "Yes. The Course Builder lets you rename courses, create modules, move and reorder lessons, and add videos, articles, or exercises without losing existing progress.",
  },
  {
    q: "Can I take timestamped notes?",
    a: "Yes. Write Markdown notes beside each lesson and attach exact playback timestamps so you can jump back to the moment a concept clicked.",
  },
  {
    q: "Can I export my data?",
    a: "Yes. Settings includes a JSON export covering your courses, lessons, progress, notes, bookmarks, resources, tasks, practice attempts, flashcards, review history, and mistakes. Flashcards also export as CSV.",
  },
  {
    q: "What works offline?",
    a: "The installed app shell and notes you explicitly save for offline reading remain accessible offline, and note or coding drafts stay saved on your device until you reconnect.",
  },
  {
    q: "How is my data stored?",
    a: "When you sign in, your workspace data is stored privately under your account in Cloud Firestore, scoped by owner security rules. The interactive demo stays strictly local in your browser.",
  },
];

const SCATTERED_ITEMS = [
  { id: "s1", label: "YouTube Watch Later · Part 7 of 19", meta: "42:10", target: "Module 1 · Lesson 3" },
  { id: "s2", label: "notes-final-v2.md (browser tab #14)", meta: "Notes", target: "Timestamp 04:12" },
  { id: "s3", label: "Duplicate intro clip — youtu.be/...", meta: "18:04", target: "Filtered out" },
  { id: "s4", label: "API validation article bookmark", meta: "12 min", target: "Module 2 · Reading" },
];

const CYCLE_STEPS = [
  { num: "01", title: "Organize", copy: "Turn playlists, articles, and docs into clear modules." },
  { num: "02", title: "Plan", copy: "Assign lessons to realistic days and study blocks." },
  { num: "03", title: "Learn", copy: "Watch and read in a calm, distraction-free room." },
  { num: "04", title: "Practice", copy: "Capture notes, drafts, and tricky mistakes." },
  { num: "05", title: "Review", copy: "Lock in concepts with spaced-repetition flashcards." },
];

const ROADMAP_PHASES = [
  { step: "01", title: "Python fundamentals", detail: "Functions, types, generators, context managers", weeks: "Weeks 1–3" },
  { step: "02", title: "Databases & SQL", detail: "Schemas, indexing, transactions, query plans", weeks: "Weeks 4–5" },
  { step: "03", title: "FastAPI services", detail: "Routing, validation, auth boundaries, async I/O", weeks: "Weeks 6–8" },
  { step: "04", title: "Backend projects", detail: "Build, test, and deploy two portfolio APIs", weeks: "Weeks 9–10" },
  { step: "05", title: "Interview preparation", detail: "DSA patterns, system design notes, review deck", weeks: "Weeks 11–12" },
];

const SAMPLE_WEEK_BARS = [
  { day: "Mon", min: 45, pct: 58 },
  { day: "Tue", min: 60, pct: 78 },
  { day: "Wed", min: 30, pct: 39 },
  { day: "Thu", min: 75, pct: 96 },
  { day: "Fri", min: 40, pct: 52 },
  { day: "Sat", min: 55, pct: 71 },
  { day: "Sun", min: 25, pct: 32 },
];

export default function Landing() {
  const user = useAuth((s) => s.user);
  const signedIn = Boolean(user);
  const reduced = useReducedMotion();

  const [subject, setSubject] = useState<Subject>("python");
  const activeModules = courses[subject];
  const allSubjectLessons = activeModules.flatMap((m) => m.lessons);
  const [lessonId, setLessonId] = useState<string>(courses.python[0].lessons[0].id);
  const lesson =
    allSubjectLessons.find((l) => l.id === lessonId) || activeModules[0].lessons[0];

  const selectSubject = (next: Subject) => {
    setSubject(next);
    setLessonId(courses[next][0].lessons[0].id);
  };

  // Preserved routing contract (verified by regression test #27)
  const workspaceHref = signedIn ? "/" : "/login";
  const importHref = signedIn
    ? "/courses/import?method=playlist"
    : "/login?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist";
  const demo = "/demo?subject=" + subject + "&lesson=" + lesson.id;

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [legal, setLegal] = useState<LegalTopic | null>(null);

  // Interactive preview controls (strictly local sample state)
  const [editPlayhead, setEditPlayhead] = useState(38);
  const [photoEv, setPhotoEv] = useState(0);
  const [mathSlope, setMathSlope] = useState(1.2);
  const [removedIds, setRemovedIds] = useState<string[]>(["s3"]);
  const [activeTab, setActiveTab] = useState<(typeof SHOWCASE_TABS)[number]["id"]>("workspace");
  const [doneLessons, setDoneLessons] = useState<string[]>(["l1"]);
  const [selectedDay, setSelectedDay] = useState("Tue");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerOn, setTimerOn] = useState(false);
  const [showcasePaused, setShowcasePaused] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!timerOn) return;
    const id = window.setInterval(() => {
      setTimerSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerOn]);

  useEffect(() => {
    if (reduced || showcasePaused || timerOn) return;
    const id = window.setInterval(() => {
      setActiveTab((prev) => {
        const idx = SHOWCASE_TABS.findIndex((t) => t.id === prev);
        return SHOWCASE_TABS[(idx + 1) % SHOWCASE_TABS.length].id;
      });
    }, 5200);
    return () => window.clearInterval(id);
  }, [reduced, showcasePaused, timerOn, activeTab]);

  const toggleRemoved = (id: string) =>
    setRemovedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const toggleDemoLesson = (id: string) =>
    setDoneLessons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const formattedTimer = `${String(Math.floor(timerSec / 60)).padStart(2, "0")}:${String(
    timerSec % 60,
  ).padStart(2, "0")}`;

  const activeTone =
    SHOWCASE_TABS.find((t) => t.id === activeTab)?.tone ?? "bg-sand";

  const keptItems = SCATTERED_ITEMS.filter((i) => !removedIds.includes(i.id));


  return (
    <div className="lp-root">
      <ScrollProgress className="!z-[60]" />
      {/* 1. Editorial Navigation */}
      <header className={`lp-header${scrolled ? " is-scrolled" : ""}`}>
        <div className="lp-header-inner">
          <Link to="/" className="lp-brand" aria-label="Currio home">
            <img src="/currio-mark.png" alt="" width={28} height={28} />
            <span>Currio</span>
          </Link>

          <nav className="lp-nav-links" aria-label="Primary">
            <a href="#product">Product</a>
            <a href="#how-it-works">How it works</a>
            <a href="#features">Features</a>
          </nav>

          <div className="lp-nav-actions">
            {!signedIn && (
              <Link to="/login" className="lp-nav-signin">
                Sign in
              </Link>
            )}
            <span className="lp-nav-cta">
              <Link to={signedIn ? workspaceHref : importHref}>
                {signedIn ? "Open workspace" : "Import a playlist"}
              </Link>
            </span>
          </div>

          <button
            type="button"
            className="lp-mobile-toggle"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((o) => !o)}
          >
            {menuOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              className="lp-mobile-menu"
              initial={reduced ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              <a href="#product" onClick={() => setMenuOpen(false)}>Product</a>
              <a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a>
              <a href="#features" onClick={() => setMenuOpen(false)}>Features</a>
              {!signedIn && (
                <Link to="/login" onClick={() => setMenuOpen(false)}>
                  Sign in
                </Link>
              )}
              <Link
                to={signedIn ? workspaceHref : importHref}
                className="lp-btn lp-btn-primary"
                onClick={() => setMenuOpen(false)}
              >
                {signedIn ? "Open workspace" : "Import a playlist"}
              </Link>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      <main>
        {/* 2. Hero — Currio Knowledge Matrix */}
        <section className="lp-hero">
          <KnowledgeMotion />
          <div className="lp-hero-inner">
            <h1 className="lp-hero-title">Turn curiosity into curriculum.</h1>
            <p className="lp-hero-copy">
              Bring your YouTube playlists, articles and study materials together.
              Learn at your own pace with organized lessons, notes, practice and a personal study plan.
            </p>
            <div className="lp-hero-ctas">
              <Link
                to={signedIn ? workspaceHref : importHref}
                className="lp-hero-cta"
                onPointerMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--mx", `${((e.clientX - r.left) / r.width) * 100}%`);
                  e.currentTarget.style.setProperty("--my", `${((e.clientY - r.top) / r.height) * 100}%`);
                }}
              >
                <span className="lp-cta-swatch" aria-hidden="true" />
                <span>{signedIn ? "Open workspace" : "Create your first course"}</span>
              </Link>
              <Link to={demo} state={{ revealDemo: true }} className="lp-hero-demo-link">
                Try a sample course
              </Link>
            </div>
          </div>
        </section>

        {/* 3. Multi-Subject Interactive Product Preview */}
        <section id="product" className="lp-section-tight">
          <div className="lp-wrap">
            <div className="lp-section-head is-center">
              <span className="lp-eyebrow">The workspace</span>
              <h2 className="lp-section-title">A place for everything you learn.</h2>
              <p className="lp-section-copy">
                Pick a subject below to explore how Currio organizes lessons, notes,
                practice prompts, and previews in one quiet workspace.
              </p>
            </div>

            <div className="lp-subject-bar" role="group" aria-label="Choose a sample subject">
              {SUBJECT_ORDER.map((key) => {
                const active = subject === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className="lp-subject-btn"
                    aria-pressed={active}
                    onClick={() => selectSubject(key)}
                  >
                    {active && (
                      <motion.span
                        layoutId="lp-subject-pill"
                        className="lp-subject-pill"
                        aria-hidden="true"
                        transition={
                          reduced
                            ? { duration: 0 }
                            : { type: "spring", stiffness: 460, damping: 36 }
                        }
                      />
                    )}
                    <span className="lp-subject-label">{subjects[key]}</span>
                  </button>
                );
              })}
            </div>

            <div className="lp-intro-frame">
              <div className="lp-browser" aria-label="Currio workspace preview">
                <div className="lp-browser-bar">
                  <span className="lp-browser-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="font-mono text-[11px]">
                    {courseNames[subject]} · sample preview
                  </span>
                  <span className="text-[11px] font-mono">{lesson.duration}</span>
                </div>

                <div className="lp-frame-grid">
                  <div className="lp-frame-outline" aria-label="Sample lessons">
                    <div className="lp-frame-outline-head">
                      {activeModules[0]?.title || "Curriculum"}
                    </div>
                    {activeModules[0]?.lessons.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={item.id === lesson.id}
                        onClick={() => setLessonId(item.id)}
                      >
                        <span>{item.title}</span>
                        <small>{item.duration}</small>
                      </button>
                    ))}
                  </div>

                  <div className="lp-frame-stage">
                    <div className="lp-frame-stage-head">
                      <h3>{lesson.title}</h3>
                      <span className="font-mono text-xs text-[#63636c]">
                        {subjects[subject]} · {lesson.duration}
                      </span>
                    </div>

                    {subject === "python" && (
                      <div className="lp-frame-media bg-[#141417] border-[#27272a]">
                        <small className="font-mono text-[11px] text-[#a1a1aa]">
                          {lesson.file || "example.py"}
                        </small>
                        <pre className="lp-frame-code border-0 p-0">
                          <code>{lesson.code}</code>
                        </pre>
                      </div>
                    )}

                    {subject === "editing" && (
                      <div className="lp-frame-media">
                        <img
                          src={editingCover}
                          alt="A camper van on a coastal highway at sunset"
                          onError={(e) => {
                            if (!e.currentTarget.src.endsWith("/coast.webp")) {
                              e.currentTarget.src = "/coast.webp";
                            }
                          }}
                        />
                        <div className="lp-frame-timeline" aria-hidden="true">
                          <span className="lp-frame-clip bg-[#f2dfcf]">A-roll · Coast</span>
                          <span className="lp-frame-clip bg-[#cfe6e8]">J-cut · Waves</span>
                          <span className="lp-frame-clip bg-[#ded8f5]">Color</span>
                          <i
                            className="lp-frame-playhead"
                            style={{ left: `${editPlayhead}%` }}
                          />
                        </div>
                        <label className="lp-frame-slider-row">
                          <span>Illustrative playhead</span>
                          <input
                            type="range"
                            min={4}
                            max={96}
                            value={editPlayhead}
                            onChange={(e) => setEditPlayhead(Number(e.target.value))}
                          />
                          <span className="font-mono">{editPlayhead}%</span>
                        </label>
                      </div>
                    )}

                    {subject === "photo" && (
                      <div className="lp-frame-media">
                        <img
                          src="/lake.webp"
                          alt="A hiker standing beside a calm alpine lake and mountains"
                          style={{
                            filter: `brightness(${(1 + photoEv * 0.22).toFixed(2)}) contrast(${(1 + Math.abs(photoEv) * 0.05).toFixed(2)})`,
                          }}
                          onError={(e) => {
                            if (!e.currentTarget.src.endsWith(photoFallback)) {
                              e.currentTarget.src = photoFallback;
                            }
                          }}
                        />
                        <label className="lp-frame-slider-row">
                          <span>Exposure demo</span>
                          <input
                            type="range"
                            min={-1.5}
                            max={1.5}
                            step={0.1}
                            value={photoEv}
                            onChange={(e) => setPhotoEv(Number(e.target.value))}
                          />
                          <span className="font-mono">
                            {photoEv > 0 ? `+${photoEv.toFixed(1)}` : photoEv.toFixed(1)} EV
                          </span>
                        </label>
                      </div>
                    )}

                    {subject === "math" && (
                      <div className="lp-frame-media">
                        <svg
                          viewBox="0 0 420 190"
                          className="w-full h-auto rounded-lg bg-[#faf7f2] border border-[#eae5de]"
                          role="img"
                          aria-label={`Interactive linear function graph with slope ${mathSlope.toFixed(1)}`}
                        >
                          <line x1={210} y1={10} x2={210} y2={180} stroke="#d4d4d8" strokeWidth={1.2} />
                          <line x1={12} y1={95} x2={408} y2={95} stroke="#d4d4d8" strokeWidth={1.2} />
                          <line
                            x1={30}
                            y1={95 - (-3 * mathSlope * 18 + 9)}
                            x2={390}
                            y2={95 - (3 * mathSlope * 18 + 9)}
                            stroke="#4338ca"
                            strokeWidth={2.5}
                            strokeLinecap="round"
                          />
                          <circle cx={210} cy={86} r={4} fill="#4338ca" />
                          <text x={18} y={28} fill="#18181b" fontSize="13" fontFamily="JetBrains Mono Variable, monospace">
                            f(x) = {mathSlope.toFixed(1)}x + 0.5
                          </text>
                        </svg>
                        <label className="lp-frame-slider-row">
                          <span>Slope m</span>
                          <input
                            type="range"
                            min={-2}
                            max={3}
                            step={0.1}
                            value={mathSlope}
                            onChange={(e) => setMathSlope(Number(e.target.value))}
                          />
                          <span className="font-mono">{mathSlope.toFixed(1)}</span>
                        </label>
                      </div>
                    )}
                  </div>

                  <aside className="lp-frame-note" aria-label="Lesson note and practice">
                    <div className="lp-frame-note-card">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#52525b]">
                          Timestamped note
                        </span>
                        <time>{lesson.timestamp}</time>
                      </div>
                      <p>{lesson.note}</p>
                    </div>

                    {lesson.practice && (
                      <div className="lp-frame-note-card">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-[#52525b]">
                          Try this practice
                        </span>
                        <p>{lesson.practice}</p>
                      </div>
                    )}

                    <div className="lp-frame-actions">
                      <Link to={demo} state={{ revealDemo: true }} className="lp-btn lp-btn-primary lp-btn-sm">
                        Open in demo workspace
                      </Link>
                      <Link
                        to={demo + "&organize=1"}
                        className="text-xs font-medium text-[#5146c7] underline underline-offset-4"
                      >
                        Organize playlist
                      </Link>
                    </div>
                  </aside>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. The Problem — Before & After */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <span className="lp-eyebrow">Clarity over clutter</span>
              <h2 className="lp-section-title">
                Your learning shouldn’t live across a dozen tabs.
              </h2>
              <p className="lp-section-copy">
                Toggle any messy link on the left to see how Currio turns scattered
                bookmarks into an ordered, finishable course.
              </p>
            </div>

            <div className="lp-transform-grid">
              <div className="lp-transform-col is-before">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[14px]">Before · Scattered resources</strong>
                  <small className="font-mono">{SCATTERED_ITEMS.length} tabs</small>
                </div>
                {SCATTERED_ITEMS.map((item) => {
                  const removed = removedIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`lp-tab-chip${removed ? " is-removed" : ""}`}
                      aria-pressed={!removed}
                      onClick={() => toggleRemoved(item.id)}
                    >
                      <span>{item.label}</span>
                      <small className="font-mono">{removed ? "Skipped" : item.meta}</small>
                    </button>
                  );
                })}
                <small>Click any row to include or exclude it from the imported syllabus.</small>
              </div>

              <div className="lp-transform-arrow" aria-hidden="true">
                <ArrowRight size={20} />
              </div>

              <div className="lp-transform-col">
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-[14px]">After · Ordered Currio course</strong>
                  <small className="font-mono">{keptItems.length} kept</small>
                </div>
                {keptItems.length === 0 ? (
                  <p className="text-sm">Select at least one resource to build your module.</p>
                ) : (
                  keptItems.map((item, idx) => (
                    <div className="lp-order-row" key={item.id}>
                      <span className="lp-order-idx">0{idx + 1}</span>
                      <div className="min-w-0 grow">
                        <div className="truncate font-medium">{item.label}</div>
                        <small>{item.target}</small>
                      </div>
                      <Check size={14} className="text-[#5146c7] shrink-0" />
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 5. Core Capabilities (Editorial Differentiated Bento) */}
        <section id="features" className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <span className="lp-eyebrow">Core capabilities</span>
              <h2 className="lp-section-title">Everything you need to keep learning.</h2>
            </div>

            <div className="lp-bento">
              <article className="lp-bento-card lp-bento-wide tone-sand">
                <div>
                  <h3>Organize</h3>
                  <p>
                    Import a YouTube playlist, paste articles, or assemble custom lessons.
                    Group everything into modules you control without duplicate clutter.
                  </p>
                </div>
                <div className="lp-mini-surface">
                  <div className="lp-mini-row">
                    <span>Module 1 · Python Core Foundations</span>
                    <small className="font-mono">3 lessons</small>
                  </div>
                  <div className="lp-mini-row">
                    <span>Module 2 · Building Reliable Web APIs</span>
                    <small className="font-mono">2 lessons</small>
                  </div>
                </div>
              </article>

              <article className="lp-bento-card lp-bento-narrow tone-peach">
                <div>
                  <h3>Plan</h3>
                  <p>
                    Set your daily study minutes and let Currio pace your syllabus across
                    the week so nothing piles up.
                  </p>
                </div>
                <div className="lp-mini-surface">
                  <div className="lp-mini-row">
                    <span>Mon · 60 min</span>
                    <small className="font-mono text-[#5146c7]">Scheduled</small>
                  </div>
                  <div className="lp-mini-row">
                    <span>Wed · 45 min</span>
                    <small className="font-mono">Balanced</small>
                  </div>
                </div>
              </article>

              <article className="lp-bento-card lp-bento-narrow tone-cyan">
                <div>
                  <h3>Learn</h3>
                  <p>
                    Watch, read, and write timestamped notes side by side. Return to the
                    exact second a concept clicked.
                  </p>
                </div>
                <div className="lp-mini-surface">
                  <div className="lp-mini-row">
                    <span className="font-mono text-[#5146c7]">04:12</span>
                    <span className="grow truncate">Type hints guide editors, not runtime.</span>
                  </div>
                </div>
              </article>

              <article className="lp-bento-card lp-bento-wide tone-lavender">
                <div>
                  <h3>Reinforce</h3>
                  <p>
                    Log mistakes you want to avoid, turn notes into flashcards, and review
                    on a spaced-repetition schedule built for long-term recall.
                  </p>
                </div>
                <div className="lp-mini-surface">
                  <div className="lp-mini-row">
                    <span>Q: Why use a generator for large sequences?</span>
                    <small className="font-mono text-[#5146c7]">Due today</small>
                  </div>
                  <div className="lp-mini-row">
                    <span>Mistake log · Off-by-one binary search bound</span>
                    <small className="font-mono">Resolved</small>
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Editorial Word-by-Word Scroll Reveal Statement (skiper70) */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <WordRevealText text="Built for learners who want fewer open tabs, clearer study plans, and ideas that actually stick." />
          </div>
        </section>

        {/* 6. Interactive 6-Tab Product Showcase (skiper78 progress carousel) */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head is-center">
              <span className="lp-eyebrow">Interactive preview</span>
              <h2 className="lp-section-title">One workspace. Every step of learning.</h2>
              <p className="lp-section-copy">
                Switch views to try realistic sample workflows directly inside this page.
              </p>
            </div>

            <TabsPrimitive.Root
              value={activeTab}
              onValueChange={(v) => setActiveTab(v as (typeof SHOWCASE_TABS)[number]["id"])}
              className="lp-showcase-root"
              onMouseEnter={() => setShowcasePaused(true)}
              onMouseLeave={() => setShowcasePaused(false)}
              onFocus={() => setShowcasePaused(true)}
              onBlur={() => setShowcasePaused(false)}
            >
              <TabsPrimitive.List className="lp-showcase-tabs" aria-label="Product showcase">
                {SHOWCASE_TABS.map((t) => {
                  const isActive = activeTab === t.id;
                  return (
                    <TabsPrimitive.Trigger
                      key={t.id}
                      value={t.id}
                      className="lp-showcase-trigger relative overflow-hidden"
                    >
                      {isActive && (
                        <motion.span
                          layoutId="lp-showcase-active-pill"
                          className="lp-showcase-active-pill"
                          aria-hidden="true"
                          transition={
                            reduced
                              ? { duration: 0 }
                              : { type: "spring", stiffness: 460, damping: 36 }
                          }
                        />
                      )}
                      <span className="lp-showcase-trigger-label">
                        <t.icon aria-hidden="true" />
                        {t.label}
                      </span>
                      {isActive && (
                        <ShowcaseTabProgress
                          activeKey={activeTab}
                          durationMs={5200}
                          paused={showcasePaused || timerOn}
                        />
                      )}
                    </TabsPrimitive.Trigger>
                  );
                })}
              </TabsPrimitive.List>

              <div className={`lp-showcase-frame ${activeTone}`}>
                <TabsPrimitive.Content value="workspace" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>A calm home base</h3>
                      <p>
                        Open Currio and immediately see your next lesson, daily study block,
                        and active tracks—without noisy feeds or competing badges.
                      </p>
                    </div>
                    <div className="lp-mini-surface">
                      {[
                        { id: "l1", title: "Functions and type hints", dur: "18:40" },
                        { id: "l2", title: "Lazy generators", dur: "24:12" },
                        { id: "l3", title: "Context managers", dur: "19:55" },
                      ].map((row) => {
                        const done = doneLessons.includes(row.id);
                        return (
                          <button
                            key={row.id}
                            type="button"
                            className="lp-mini-row w-full text-left"
                            onClick={() => toggleDemoLesson(row.id)}
                          >
                            <span className="flex items-center gap-2">
                              {done ? (
                                <CheckCircle2 size={15} className="text-[#5146c7]" />
                              ) : (
                                <Circle size={15} className="text-[#a1a1aa]" />
                              )}
                              <span className={done ? "line-through text-[#66625d]" : ""}>
                                {row.title}
                              </span>
                            </span>
                            <small className="font-mono">{row.dur}</small>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </TabsPrimitive.Content>

                <TabsPrimitive.Content value="courses" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>Structured syllabus, your way</h3>
                      <p>
                        Organize playlists, docs, and exercises into clean modules with clear
                        completion percentages and understanding states.
                      </p>
                    </div>
                    <div className="lp-mini-surface">
                      <div className="lp-mini-row">
                        <span className="font-medium">Python Foundations</span>
                        <small className="font-mono text-[#5146c7]">68%</small>
                      </div>
                      <div className="lp-wm-progress">
                        <i style={{ width: "68%" }} />
                      </div>
                      <div className="lp-mini-row">
                        <span className="font-medium">Striver’s A2Z DSA</span>
                        <small className="font-mono text-[#5146c7]">35%</small>
                      </div>
                      <div className="lp-wm-progress">
                        <i style={{ width: "35%" }} />
                      </div>
                    </div>
                  </div>
                </TabsPrimitive.Content>

                <TabsPrimitive.Content value="planner" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>Realistic weekly pacing</h3>
                      <p>
                        Pick a day to inspect its planned focus blocks. Stay balanced against
                        your available daily study minutes.
                      </p>
                    </div>
                    <div className="lp-mini-surface">
                      <div className="grid grid-cols-5 gap-1.5">
                        {["Mon", "Tue", "Wed", "Thu", "Fri"].map((d) => (
                          <button
                            key={d}
                            type="button"
                            className={`py-2 rounded-lg text-xs font-medium border ${
                              selectedDay === d
                                ? "bg-[#111111] text-white border-[#111111]"
                                : "bg-[#faf7f2] text-[#52504d] border-[#eae5de]"
                            }`}
                            onClick={() => setSelectedDay(d)}
                          >
                            {d}
                          </button>
                        ))}
                      </div>
                      <div className="lp-mini-row mt-1">
                        <span>
                          {selectedDay === "Mon" && "Python generators · 25m"}
                          {selectedDay === "Tue" && "Binary search practice · 35m"}
                          {selectedDay === "Wed" && "FastAPI schemas · 30m"}
                          {selectedDay === "Thu" && "SQL indexing notes · 25m"}
                          {selectedDay === "Fri" && "Weekly flashcard review · 20m"}
                        </span>
                        <small className="font-mono text-[#5146c7]">Planned</small>
                      </div>
                    </div>
                  </div>
                </TabsPrimitive.Content>

                <TabsPrimitive.Content value="focus" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>Uninterrupted focus timer</h3>
                      <p>
                        Start a sample 25-minute block right here. Inside the workspace, your
                        timer stays synced across lessons and logs real study sessions.
                      </p>
                    </div>
                    <div className="lp-mini-surface items-center text-center py-6">
                      <div className="font-mono text-[40px] font-medium tracking-tight text-[#111111]">
                        {formattedTimer}
                      </div>
                      <div className="flex items-center gap-2 mt-2">
                        <button
                          type="button"
                          className="lp-btn lp-btn-primary lp-btn-sm"
                          onClick={() => setTimerOn((v) => !v)}
                        >
                          {timerOn ? <Pause size={14} /> : <Play size={14} />}
                          {timerOn ? "Pause" : "Start"}
                        </button>
                        <button
                          type="button"
                          className="lp-btn lp-btn-secondary lp-btn-sm"
                          onClick={() => {
                            setTimerOn(false);
                            setTimerSec(25 * 60);
                          }}
                        >
                          Reset
                        </button>
                      </div>
                    </div>
                  </div>
                </TabsPrimitive.Content>

                <TabsPrimitive.Content value="revision" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>Spaced repetition built in</h3>
                      <p>
                        Click the sample flashcard to reveal the answer—reviewing directly
                        from notes and logged mistakes keeps concepts sharp.
                      </p>
                      <small className="block mt-2 font-mono">
                        {cardFlipped ? "Rate recall below to advance" : "Click card to flip"}
                      </small>
                    </div>
                    <div className="lp-stack-front">
                      <FlipCard
                        flipped={cardFlipped}
                        onToggle={() => setCardFlipped((f) => !f)}
                        front={
                          <div className="flex flex-col gap-1.5">
                            <small className="font-mono uppercase tracking-wider text-[#5146c7]">
                              Question · Active recall
                            </small>
                            <div className="text-[15px] leading-relaxed text-[#111111]">
                              {lesson.question || "Does Python enforce function type hints at runtime?"}
                            </div>
                          </div>
                        }
                        back={
                          <div className="flex flex-col gap-1.5">
                            <small className="font-mono uppercase tracking-wider text-[#5146c7]">
                              Answer
                            </small>
                            <div className="text-[15px] leading-relaxed text-[#111111]">
                              {lesson.note}
                            </div>
                          </div>
                        }
                      />
                    </div>
                  </div>
                </TabsPrimitive.Content>

                <TabsPrimitive.Content value="analytics" className="lp-showcase-content">
                  <div className="lp-showcase-panel">
                    <div>
                      <h3>Honest progress tracking</h3>
                      <p>
                        See real planned vs. completed study minutes across your week. Zero
                        inflated streaks or artificial scores.
                      </p>
                      <small className="block mt-2 font-mono">Sample data preview</small>
                    </div>
                    <div className="lp-mini-surface">
                      <div className="lp-chart-bars" role="img" aria-label="Sample weekly study minutes">
                        {SAMPLE_WEEK_BARS.map((b) => (
                          <div className="lp-chart-col" key={b.day}>
                            <i style={{ height: `${b.pct}%` }} title={`${b.day}: ${b.min} min`} />
                            <span>{b.day}</span>
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center justify-between text-xs text-[#66625d]">
                        <span>330 min total (sample week)</span>
                        <span className="font-mono">Sample data</span>
                      </div>
                    </div>
                  </div>
                </TabsPrimitive.Content>
              </div>
            </TabsPrimitive.Root>
          </div>
        </section>

        {/* 7. Learning Cycle */}
        <section id="how-it-works" className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head is-center">
              <span className="lp-eyebrow">How it works</span>
              <h2 className="lp-section-title">Progress is a process.</h2>
              <p className="lp-section-copy">
                Every feature connects into one quiet cycle that takes you from saving a
                link to truly understanding the material.
              </p>
            </div>

            <StickyCardStack
              items={CYCLE_STEPS.map((step, index) => ({
                id: step.num,
                step: `Step ${step.num}`,
                title: step.title,
                copy: step.copy,
                meta: `${index + 1} / ${CYCLE_STEPS.length}`,
                accent: ["#5146c7", "#c58345", "#527bb5", "#398c83", "#5146c7"][index],
              }))}
            />
          </div>
        </section>

        {/* 8. AI Roadmap Showcase (Demo preview) */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-roadmap-surface">
              <div className="flex flex-col gap-4">
                <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-[#5146c7]">
                  <Sparkles size={14} />
                  <span>Demo preview · Sample roadmap</span>
                </div>
                <h2 className="lp-section-title">Start with a goal. Build a path.</h2>
                <p className="lp-section-copy">
                  Sketch out a structured multi-week sequence before you commit, then connect
                  your favorite courses and exercises to each milestone.
                </p>
                <div className="lp-prompt-card">
                  “I want to become a Python backend developer in three months.”
                </div>
                <small>
                  Static example roadmap for illustration. You can build and customize paths
                  directly inside Learning Paths.
                </small>
              </div>

              <SvgScrollSpine>
                <div className="lp-roadmap-list">
                  {ROADMAP_PHASES.map((phase) => (
                    <div className="lp-roadmap-item" key={phase.step}>
                      <span className="font-mono text-xs text-[#5146c7]">{phase.step}</span>
                      <div className="min-w-0">
                        <strong>{phase.title}</strong>
                        <small>{phase.detail}</small>
                      </div>
                      <small className="font-mono shrink-0">{phase.weeks}</small>
                    </div>
                  ))}
                </div>
              </SvgScrollSpine>
            </div>
          </div>
        </section>

        {/* 9. Real Learning Scenarios */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head">
              <span className="lp-eyebrow">Built for real study</span>
              <h2 className="lp-section-title">Built for the way you learn.</h2>
              <p className="lp-section-copy">
                Combine distinct subjects into one steady daily plan—no juggling separate
                apps for algorithms, languages, and backend projects.
              </p>
            </div>

            <ExpandOnHoverRail
              items={[
                {
                  id: "dsa",
                  kicker: "Algorithms",
                  title: "DSA",
                  copy: "Work through structured problem sheets, save solution drafts, and log edge-case mistakes for later review.",
                  meta: "Practice drafts · Mistake log",
                  accent: "#c58345",
                },
                {
                  id: "python",
                  kicker: "Language",
                  title: "Python",
                  copy: "Follow curated video tutorials with timestamped Markdown notes tied directly to the lesson moment.",
                  meta: "Playlist import · Timestamped notes",
                  accent: "#527bb5",
                },
                {
                  id: "fastapi",
                  kicker: "Backend",
                  title: "FastAPI",
                  copy: "Pair official documentation with project milestones and keep everything scheduled alongside your daily study goal.",
                  meta: "Docs links · Unified planner",
                  accent: "#398c83",
                },
              ]}
            />
          </div>
        </section>

        {/* 10. Frequently Asked Questions */}
        <section id="faq" className="lp-section lp-rule-top">
          <div className="lp-wrap">
            <div className="lp-section-head is-center">
              <span className="lp-eyebrow">Questions</span>
              <h2 className="lp-section-title">Everything you should know.</h2>
            </div>
            <SpringAccordion
              variant="editorial"
              items={FAQ_ITEMS.map((item) => ({
                title: item.q,
                content: <p className="m-0">{item.a}</p>,
              }))}
            />
          </div>
        </section>

        {/* 11. Final CTA */}
        <section className="lp-section lp-rule-top">
          <div className="lp-wrap lp-closing">
            <span className="lp-eyebrow">Ready when you are</span>
            <h2>Study with intention.</h2>
            <p className="lp-section-copy max-w-[46ch]">
              Bring your current playlists and reading lists into one calm workspace built
              for steady, measurable progress.
            </p>
            <div className="lp-hero-ctas">
              <Link to={signedIn ? workspaceHref : importHref} className="lp-btn lp-btn-primary">
                {signedIn ? "Open workspace" : "Create your first course"}
                <ArrowRight />
              </Link>
              <Link to={demo} state={{ revealDemo: true }} className="lp-btn lp-btn-secondary">
                Try a sample course
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Compact Editorial Footer */}
      <footer className="lp-footer">
        <div className="lp-wrap lp-footer-inner">
          <Link to="/" className="lp-brand">
            <img src="/currio-mark.png" alt="" width={24} height={24} />
            <span>Currio</span>
          </Link>
          <div className="lp-footer-links">
            <a href="#product">Product</a>
            <a href="#how-it-works">How it works</a>
            <a href="#faq">FAQ</a>
            <Link to={demo} state={{ revealDemo: true }}>Demo</Link>
            <button type="button" onClick={() => setLegal("privacy")}>Privacy</button>
            <button type="button" onClick={() => setLegal("terms")}>Terms</button>
            <button type="button" onClick={() => setLegal("contact")}>Contact</button>
            <Theme />
          </div>
        </div>
      </footer>

      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </div>
  );
}
