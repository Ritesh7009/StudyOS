import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock3,
  Layers,
  ListVideo,
  NotebookPen,
  PlayCircle,
  Route,
  CalendarDays,
  Code2,
} from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import LegalModal, { type LegalTopic } from "./LegalModal";

type PreviewTab = "overview" | "builder" | "player" | "revision";

const SAMPLE_MODULES = [
  {
    title: "1. Python Core Foundations",
    duration: "2h 15m",
    lessons: [
      { title: "Functions, scopes, and type annotations", duration: "18:40", done: true },
      { title: "Data structures and comprehensions", duration: "24:12", done: true },
      { title: "Error handling and context managers", duration: "19:55", done: false },
    ],
  },
  {
    title: "2. Building HTTP APIs",
    duration: "3h 05m",
    lessons: [
      { title: "Routing, validation, and Pydantic models", duration: "27:30", done: false },
      { title: "Async handlers and database sessions", duration: "31:18", done: false },
    ],
  },
];

const WORKFLOW_STEPS = [
  {
    num: "01",
    title: "Import",
    desc: "Bring in YouTube playlists, single videos, documentation, and links.",
    icon: ListVideo,
  },
  {
    num: "02",
    title: "Organize",
    desc: "Group lessons into modules, learning paths, and prerequisite stages.",
    icon: Route,
  },
  {
    num: "03",
    title: "Learn",
    desc: "Study in a calm player with focus mode and timestamped Markdown notes.",
    icon: PlayCircle,
  },
  {
    num: "04",
    title: "Practice",
    desc: "Record quiz attempts, coding drafts, and project milestone checklists.",
    icon: Code2,
  },
  {
    num: "05",
    title: "Revise",
    desc: "Review flashcards on a spaced-repetition schedule built from your notes.",
    icon: Layers,
  },
];

export default function Landing() {
  const [previewTab, setPreviewTab] = useState<PreviewTab>("overview");
  const [cardFlipped, setCardFlipped] = useState(false);
  const [legal, setLegal] = useState<LegalTopic | null>(null);

  return (
    <div className="lp-shell">
      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Link to="/" aria-label="Currio home" className="shrink-0">
            <Logo />
          </Link>

          <nav className="lp-links" aria-label="Landing navigation">
            <a href="#features">Features</a>
            <a href="#how-it-works">How it works</a>
            <Link to="/demo">Interactive demo</Link>
          </nav>

          <div className="row !gap-2 shrink-0">
            <Theme />
            <Button variant="ghost" asChild className="hidden sm:inline-flex">
              <Link to="/login">Sign in</Link>
            </Button>
            <Button asChild>
              <Link to="/signup">Get started</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="lp-hero">
          <div className="lp-container">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <motion.div
                initial={{ opacity: 0.92, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-5"
              >
                <h1>
                  Turn curiosity
                  <br />
                  into curriculum.
                </h1>
                <p className="lp-hero-copy">
                  Build your own courses from YouTube, documentation and the
                  resources you trust. Organize your learning, stay consistent
                  and master new skills at your own pace.
                </p>
                <div className="row wrap !gap-3">
                  <Button asChild className="min-h-[42px] px-5">
                    <Link to="/signup">
                      Start learning
                      <ArrowRight />
                    </Link>
                  </Button>
                  <Button variant="secondary" asChild className="min-h-[42px] px-5">
                    <a href="#how-it-works">See how it works</a>
                  </Button>
                </div>
                <div className="mt-5 text-xs muted">
                  Want to look around first?{" "}
                  <Link to="/demo" className="link font-medium">
                    Try the read-only Python demo
                  </Link>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0.9, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-7"
              >
                <div className="lp-preview-frame" aria-label="Currio interface preview">
                  <div className="lp-preview-chrome">
                    <div className="tabs row !gap-4 border-b-0">
                      {(
                        [
                          ["overview", "Overview"],
                          ["builder", "Builder"],
                          ["player", "Player"],
                          ["revision", "Revision"],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={previewTab === id}
                          className="!py-1"
                          onClick={() => {
                            setPreviewTab(id);
                            setCardFlipped(false);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <small className="hidden sm:inline text-[11px]">
                      Example preview
                    </small>
                  </div>

                  <div className="p-5 sm:p-6 bg-[var(--bg)] min-h-[300px]">
                    {previewTab === "overview" && (
                      <div className="stack">
                        <div className="kpi-strip">
                          <div className="kpi-cell">
                            <small>Curriculum</small>
                            <strong>Python Backend</strong>
                          </div>
                          <div className="kpi-cell">
                            <small>Modules</small>
                            <strong className="tabular">2</strong>
                          </div>
                          <div className="kpi-cell">
                            <small>Completed</small>
                            <strong className="tabular">2 / 5</strong>
                          </div>
                          <div className="kpi-cell">
                            <small>Due cards</small>
                            <strong className="tabular">3</strong>
                          </div>
                        </div>

                        <div className="card stack !p-4">
                          <div className="row wrap">
                            <div className="grow">
                              <small>Continue learning</small>
                              <h3 className="mt-0.5">
                                Error handling and context managers
                              </h3>
                              <small className="tabular">
                                Module 1 · 19:55 · Example lesson
                              </small>
                            </div>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => setPreviewTab("player")}
                            >
                              Open player
                            </Button>
                          </div>
                          <progress value={40} max={100} aria-label="Sample course progress" />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="card stack !gap-1.5 !p-4">
                            <small>Today’s plan</small>
                            <div className="text-sm font-medium">
                              Context managers &amp; custom exceptions
                            </div>
                            <small className="tabular">30 min · Scheduled</small>
                          </div>
                          <div className="card stack !gap-1.5 !p-4">
                            <small>Linked note</small>
                            <div className="text-sm font-medium">
                              Why __exit__ suppresses exceptions
                            </div>
                            <small className="tabular">Timestamp 08:14 · Markdown</small>
                          </div>
                        </div>
                      </div>
                    )}

                    {previewTab === "builder" && (
                      <div className="stack">
                        {SAMPLE_MODULES.map((mod) => (
                          <div className="module" key={mod.title}>
                            <div className="row pb-2">
                              <strong className="text-sm grow">{mod.title}</strong>
                              <small className="tabular">{mod.duration}</small>
                            </div>
                            {mod.lessons.map((lesson) => (
                              <div className="line row !py-2" key={lesson.title}>
                                {lesson.done ? (
                                  <CheckCircle2 className="green shrink-0 w-4 h-4" />
                                ) : (
                                  <Circle className="muted shrink-0 w-4 h-4" />
                                )}
                                <span className="text-sm grow truncate">
                                  {lesson.title}
                                </span>
                                <small className="tabular">{lesson.duration}</small>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    )}

                    {previewTab === "player" && (
                      <div className="grid grid-cols-1 sm:grid-cols-5 gap-4">
                        <div className="sm:col-span-3 stack !gap-3">
                          <div
                            className="rounded-lg border border-[var(--line)] aspect-video grid place-items-center p-4 text-center"
                            style={{
                              background:
                                "linear-gradient(135deg, rgba(30,33,56,0.92), rgba(20,21,34,0.98))",
                            }}
                          >
                            <div className="stack items-center !gap-2">
                              <PlayCircle className="w-9 h-9 text-[#BFAEED]" />
                              <div className="text-sm font-medium text-[#F4F2EA]">
                                Error handling and context managers
                              </div>
                              <small className="text-[#A1A1B5]">
                                Official YouTube embed opens here inside your workspace
                              </small>
                            </div>
                          </div>
                          <div className="row">
                            <span className="text-xs muted grow">
                              Keyboard shortcuts: J/K lesson · F focus · T theater
                            </span>
                            <Button
                              type="button"
                              variant="secondary"
                              className="!min-h-[30px] !py-1 !text-xs"
                              onClick={() => setPreviewTab("revision")}
                            >
                              Try revision
                            </Button>
                          </div>
                        </div>

                        <div className="sm:col-span-2 card stack !p-3.5 !gap-2.5">
                          <div className="row">
                            <NotebookPen className="w-4 h-4 muted" />
                            <strong className="text-xs">Timestamped note</strong>
                          </div>
                          <div className="text-xs leading-relaxed">
                            <span className="mono text-[var(--accent)]">08:14</span>{" "}
                            A context manager guarantees cleanup even when an
                            exception interrupts execution.
                          </div>
                          <pre className="p-2.5 rounded border border-[var(--line)] bg-[var(--side)] overflow-x-auto">
                            <code className="text-[11px]">{`with open("data.json") as f:\n    payload = json.load(f)`}</code>
                          </pre>
                          <div className="row !gap-1.5 text-[11px] muted">
                            <Clock3 className="w-3.5 h-3.5" />
                            Saved as Markdown
                          </div>
                        </div>
                      </div>
                    )}

                    {previewTab === "revision" && (
                      <div className="card stack !p-5 min-h-[248px] justify-between">
                        <div className="row">
                          <small>Python Core · Example card</small>
                          <span className="grow" />
                          <small className="tabular">SM-2 interval preview</small>
                        </div>
                        <div className="stack !gap-2 my-3">
                          <div className="text-base font-medium">
                            When should you prefer a context manager over manual{" "}
                            <code>try / finally</code>?
                          </div>
                          {cardFlipped && (
                            <p className="text-sm pt-3 border-t border-[var(--line)]">
                              Whenever a resource needs deterministic setup and
                              teardown across multiple call sites — files,
                              locks, network sessions, or database transactions.
                            </p>
                          )}
                        </div>
                        <div className="row wrap !gap-2">
                          <Button
                            type="button"
                            variant={cardFlipped ? "secondary" : "default"}
                            onClick={() => setCardFlipped((v) => !v)}
                          >
                            {cardFlipped ? "Hide answer" : "Show answer"}
                          </Button>
                          {cardFlipped && (
                            <span className="text-xs muted">
                              Rate Again, Hard, Good, or Easy in your queue.
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        <section id="how-it-works" className="py-12 border-t border-[var(--line)]">
          <div className="lp-container stack !gap-6">
            <div className="max-w-xl">
              <h2 className="text-xl sm:text-2xl">
                A calm workflow from scattered links to lasting mastery
              </h2>
              <p className="mt-2 text-sm sm:text-base">
                Move through every skill with the same predictable rhythm —
                without tab sprawl or distracting social feeds.
              </p>
            </div>
            <div className="lp-workflow">
              {WORKFLOW_STEPS.map((step) => {
                const Icon = step.icon;
                return (
                  <div className="lp-step" key={step.num}>
                    <div className="row justify-between">
                      <small className="mono">{step.num}</small>
                      <Icon className="w-4 h-4 muted" />
                    </div>
                    <h3 className="mt-1">{step.title}</h3>
                    <p className="text-xs leading-relaxed">{step.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="features" className="py-12 border-t border-[var(--line)]">
          <div className="lp-container stack !gap-6">
            <div className="max-w-xl">
              <h2 className="text-xl sm:text-2xl">
                Everything a serious self-learner needs
              </h2>
              <p className="mt-2 text-sm sm:text-base">
                Designed for multi-week courses, deep technical study, and
                consistent daily sessions.
              </p>
            </div>

            <div className="lp-bento">
              <div className="lp-feature lp-bento-wide">
                <ListVideo className="w-5 h-5 text-[var(--accent)]" />
                <h3>01. Turn playlists into structured courses</h3>
                <p className="text-sm max-w-[60ch]">
                  Import a single YouTube playlist, combine multiple playlists
                  and standalone videos, or build from scratch. Search large
                  previews, exclude duplicates, check embeddability, and divide
                  lessons into named modules before saving.
                </p>
              </div>

              <div className="lp-feature">
                <Route className="w-5 h-5 text-[var(--accent)]" />
                <h3>02. Organize personalized learning paths</h3>
                <p className="text-sm">
                  Sequence courses into roadmaps with explicit prerequisites,
                  optional stages, milestones, and target deadlines.
                </p>
              </div>

              <div className="lp-feature">
                <PlayCircle className="w-5 h-5 text-[var(--accent)]" />
                <h3>03. Study with an integrated player</h3>
                <p className="text-sm">
                  Keep official YouTube playback front and center with theater
                  mode, distraction-free focus mode, and saved resume positions.
                </p>
              </div>

              <div className="lp-feature lp-bento-wide">
                <NotebookPen className="w-5 h-5 text-[var(--accent)]" />
                <h3>04. Capture timestamped notes &amp; linked resources</h3>
                <p className="text-sm max-w-[60ch]">
                  Write Markdown notes with fenced code blocks, checklists, and
                  clickable video timestamps. Turn any note into a flashcard and
                  attach documentation, GitHub repos, articles, and PDF links
                  directly to the lesson.
                </p>
              </div>

              <div className="lp-feature">
                <CalendarDays className="w-5 h-5 text-[var(--accent)]" />
                <h3>05. Plan and track your learning</h3>
                <p className="text-sm">
                  Use deterministic scheduling to map remaining lessons into
                  your weekly study capacity, track actual sessions, and export
                  your schedule as <code>.ics</code>.
                </p>
              </div>

              <div className="lp-feature lp-bento-wide">
                <Layers className="w-5 h-5 text-[var(--accent)]" />
                <h3>06. Reinforce knowledge through revision</h3>
                <p className="text-sm max-w-[60ch]">
                  Review Q&amp;A, concept, and code flashcards one card at a
                  time using SM-2 spaced repetition. Every course, note, plan,
                  and review log stays privately under your own account.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section className="py-12 border-t border-[var(--line)]">
          <div className="lp-container">
            <div className="card p-7 sm:p-10 row wrap justify-between !gap-6">
              <div className="max-w-lg stack !gap-2">
                <h2 className="text-xl sm:text-2xl">
                  Ready to build your first curriculum?
                </h2>
                <p className="text-sm sm:text-base">
                  Create a free workspace to save your courses, notes, progress,
                  and study schedule privately. Or inspect the read-only Python
                  curriculum demo first.
                </p>
              </div>
              <div className="row wrap !gap-3">
                <Button variant="secondary" asChild>
                  <Link to="/demo">Open demo</Link>
                </Button>
                <Button asChild>
                  <Link to="/signup">
                    Start learning
                    <ArrowRight />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container row wrap justify-between !gap-4">
          <div className="row !gap-3">
            <Logo />
            <span aria-hidden="true">·</span>
            <span>Turn curiosity into curriculum.</span>
          </div>
          <div className="auth-legal !pt-0">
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
        </div>
      </footer>

      {legal && <LegalModal topic={legal} close={() => setLegal(null)} />}
    </div>
  );
}
