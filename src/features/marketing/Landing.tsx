import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Layers,
  Menu,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { useAuth } from "../../services/api";
import KnowledgeMotion from "./KnowledgeMotion";
import LegalModal, { type LegalTopic } from "./LegalModal";
import { ScrollProgress } from "../../components/ui/effects";
import { courses, type Subject } from "./sample";
import "./landing.css";

const SHOWCASE_TABS = [
  { id: "workspace", label: "Workspace", tone: "bg-sand" },
  { id: "courses", label: "Courses", tone: "bg-cyan" },
  { id: "planner", label: "Planner", tone: "bg-peach" },
  { id: "focus", label: "Focus", tone: "bg-lavender" },
  { id: "revision", label: "Revision", tone: "bg-cyan" },
  { id: "analytics", label: "Analytics", tone: "bg-sand" },
] as const;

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
  { num: "04", title: "Practice", copy: "Capture notes, code drafts, and tricky mistakes." },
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

  const [subject] = useState<Subject>("python");
  const lesson = courses[subject][0].lessons[0];

  // Preserved routing contract (verified by regression test #27)
  const workspaceHref = signedIn ? "/" : "/login";
  const importHref = signedIn
    ? "/courses/import?method=playlist"
    : "/login?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist";
  const demo = "/demo?subject=" + subject + "&lesson=" + lesson.id;

  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [legal, setLegal] = useState<LegalTopic | null>(null);

  // Interactive states for Before/After and 6-tab Showcase
  const [removedIds, setRemovedIds] = useState<string[]>(["s3"]);
  const [activeTab, setActiveTab] = useState<(typeof SHOWCASE_TABS)[number]["id"]>("workspace");
  const [doneLessons, setDoneLessons] = useState<string[]>(["l1"]);
  const [selectedDay, setSelectedDay] = useState("Tue");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [timerSec, setTimerSec] = useState(25 * 60);
  const [timerOn, setTimerOn] = useState(false);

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
              One calm workspace to organize courses, plan your week, and retain what you learn.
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
                <span>{signedIn ? "Open workspace" : "Start learning"}</span>
              </Link>
              <Link to={demo} className="lp-hero-demo-link">
                Explore interactive demo
              </Link>
            </div>
          </div>
        </section>

        {/* 3. Product Introduction */}
        <section id="product" className="lp-section-tight">
          <div className="lp-wrap">
            <div className="lp-section-head is-center">
              <span className="lp-eyebrow">The workspace</span>
              <h2 className="lp-section-title">A place for everything you learn.</h2>
              <p className="lp-section-copy">
                One quiet surface for your active courses, today’s planned lessons,
                timestamped notes, and spaced-repetition reviews.
              </p>
            </div>

            <div className="lp-intro-frame">
              <div className="lp-browser" aria-label="Currio workspace preview">
                <div className="lp-browser-bar">
                  <span className="lp-browser-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span className="font-mono text-[11px]">currio.ai.studio · sample workspace</span>
                  <span className="text-[11px]">65 min planned</span>
                </div>

                <div className="lp-workspace-mock">
                  <div className="lp-wm-side" aria-hidden="true">
                    <div className="lp-wm-nav is-active">
                      <Layers size={14} /> Overview
                    </div>
                    <div className="lp-wm-nav">
                      <BookOpen size={14} /> Courses
                    </div>
                    <div className="lp-wm-nav">
                      <CalendarDays size={14} /> Planner
                    </div>
                    <div className="lp-wm-nav">
                      <Clock size={14} /> Focus
                    </div>
                    <div className="lp-wm-nav">
                      <RotateCcw size={14} /> Revision
                    </div>
                  </div>

                  <div className="lp-wm-main">
                    <div className="lp-wm-hero-card">
                      <div>
                        <small className="font-mono text-[11px] uppercase tracking-wider text-[#5146c7]">
                          Up next · Python Foundations
                        </small>
                        <h3>Functions and type hints</h3>
                        <small className="text-[#52525b]">18:40 video · 2 timestamped notes</small>
                      </div>
                      <span className="lp-btn lp-btn-primary lp-btn-sm" aria-hidden="true">
                        Resume
                      </span>
                    </div>

                    <div className="lp-wm-courses">
                      <div className="lp-wm-course">
                        <strong className="text-[13.5px] text-[#18181b]">Striver’s A2Z DSA</strong>
                        <small className="text-[#52525b]">42 of 120 lessons · Binary Search</small>
                        <div className="lp-wm-progress">
                          <i style={{ width: "35%" }} />
                        </div>
                      </div>
                      <div className="lp-wm-course">
                        <strong className="text-[13.5px] text-[#18181b]">FastAPI Backend Path</strong>
                        <small className="text-[#52525b]">8 of 14 lessons · Validation</small>
                        <div className="lp-wm-progress">
                          <i style={{ width: "57%" }} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="lp-wm-right">
                    <strong className="text-[12.5px] font-semibold text-[#18181b]">
                      Today’s schedule
                    </strong>
                    <div className="lp-wm-agenda-row">
                      <span>Lazy generators</span>
                      <span className="font-mono text-[11px] text-[#63636c]">24m</span>
                    </div>
                    <div className="lp-wm-agenda-row">
                      <span>SQL indexing practice</span>
                      <span className="font-mono text-[11px] text-[#63636c]">25m</span>
                    </div>
                    <div className="lp-wm-agenda-row">
                      <span>Flashcard review (4 due)</span>
                      <span className="font-mono text-[11px] text-[#63636c]">16m</span>
                    </div>
                  </div>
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

        {/* 6. Interactive 6-Tab Product Showcase */}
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
            >
              <TabsPrimitive.List className="lp-showcase-tabs" aria-label="Product showcase">
                {SHOWCASE_TABS.map((t) => {
                  const isActive = activeTab === t.id;
                  return (
                    <TabsPrimitive.Trigger key={t.id} value={t.id} className="lp-showcase-trigger">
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
                      <span className="lp-showcase-trigger-label">{t.label}</span>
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
                    </div>
                    <button
                      type="button"
                      className="lp-mini-surface text-left py-6 px-5 cursor-pointer hover:border-[#d8d2ca] transition-colors"
                      onClick={() => setCardFlipped((f) => !f)}
                    >
                      <small className="font-mono uppercase tracking-wider text-[#5146c7]">
                        {cardFlipped ? "Answer · Click to flip" : "Question · Click to reveal"}
                      </small>
                      <div className="text-[15px] leading-relaxed text-[#111111] mt-1">
                        {cardFlipped
                          ? "No. Type hints help editors and static checkers catch bugs; Python does not enforce them at runtime."
                          : "Does Python enforce function type hints at runtime?"}
                      </div>
                    </button>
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

            <div className="lp-cycle">
              {CYCLE_STEPS.map((step) => (
                <div className="lp-cycle-step" key={step.num}>
                  <span className="lp-cycle-num">{step.num}</span>
                  <h3>{step.title}</h3>
                  <p>{step.copy}</p>
                </div>
              ))}
            </div>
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

            <div className="lp-scenarios">
              <div className="lp-scenario-card">
                <span className="lp-track-line" style={{ background: "#c58345" }} />
                <h3>DSA</h3>
                <p>
                  Work through structured problem sheets, save solution drafts, and log
                  edge-case mistakes for later review.
                </p>
                <small className="font-mono mt-auto">Practice drafts · Mistake log</small>
              </div>
              <div className="lp-scenario-card">
                <span className="lp-track-line" style={{ background: "#527bb5" }} />
                <h3>Python</h3>
                <p>
                  Follow curated video tutorials with timestamped Markdown notes tied directly
                  to the lesson moment.
                </p>
                <small className="font-mono mt-auto">Playlist import · Timestamped notes</small>
              </div>
              <div className="lp-scenario-card">
                <span className="lp-track-line" style={{ background: "#398c83" }} />
                <h3>FastAPI</h3>
                <p>
                  Pair official documentation with project milestones and keep everything
                  scheduled alongside your daily study goal.
                </p>
                <small className="font-mono mt-auto">Docs links · Unified planner</small>
              </div>
            </div>
          </div>
        </section>

        {/* 10. Final CTA */}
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
                {signedIn ? "Open workspace" : "Start using Currio"}
                <ArrowRight />
              </Link>
              <Link to={demo} className="lp-btn lp-btn-secondary">
                Explore demo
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
            <Link to={demo}>Demo</Link>
            <button type="button" onClick={() => setLegal("privacy")}>Privacy</button>
            <button type="button" onClick={() => setLegal("terms")}>Terms</button>
            <button type="button" onClick={() => setLegal("contact")}>Contact</button>
          </div>
        </div>
      </footer>

      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </div>
  );
}
