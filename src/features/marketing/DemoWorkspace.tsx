import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Layers,
  NotebookPen,
  PlayCircle,
  RotateCcw,
} from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../services/api";

type DemoLesson = {
  id: string;
  title: string;
  duration: string;
  note: string;
  timestamp: string;
  code: string;
};

type DemoModule = {
  title: string;
  lessons: DemoLesson[];
};

const DEMO_MODULES: DemoModule[] = [
  {
    title: "Module 1 — Python Core Foundations",
    lessons: [
      {
        id: "py-1",
        title: "Functions, scopes, and type hints",
        duration: "18:40",
        timestamp: "04:12",
        note: "Type annotations document contracts for editors and linters without adding runtime overhead by default.",
        code: `def greet(name: str) -> str:\n    return f"Hello, {name}"`,
      },
      {
        id: "py-2",
        title: "Iterables, generators, and comprehensions",
        duration: "24:12",
        timestamp: "11:05",
        note: "Prefer generator expressions over list comprehensions when streaming large datasets to keep memory constant.",
        code: `squares = (n * n for n in range(1000))\nfirst_five = [next(squares) for _ in range(5)]`,
      },
      {
        id: "py-3",
        title: "Exceptions and context managers",
        duration: "19:55",
        timestamp: "08:14",
        note: "Use `with` blocks for files, locks, and database sessions so cleanup runs reliably even when errors occur.",
        code: `with open("config.json", encoding="utf-8") as f:\n    config = json.load(f)`,
      },
    ],
  },
  {
    title: "Module 2 — Building Reliable Web APIs",
    lessons: [
      {
        id: "py-4",
        title: "Request validation & schema design",
        duration: "27:30",
        timestamp: "09:42",
        note: "Validate incoming payloads at the boundary before running business logic or writing to the database.",
        code: `class LessonInput(BaseModel):\n    title: str\n    duration: int = 0`,
      },
      {
        id: "py-5",
        title: "Testing endpoints and error states",
        duration: "22:18",
        timestamp: "13:20",
        note: "Cover both nominal responses and boundary failures: missing records, invalid inputs, and unauthorized access.",
        code: `def test_missing_course_returns_404(client):\n    res = client.get("/courses/does-not-exist")\n    assert res.status_code == 404`,
      },
    ],
  },
];

const DEMO_CARDS = [
  {
    q: "Why do context managers improve reliability over manual close() calls?",
    a: "Python guarantees __exit__ runs when leaving the `with` block, even if an exception is raised or a function returns early.",
  },
  {
    q: "When is a generator preferable to a list comprehension?",
    a: "When you only iterate once or handle large streams, because generators compute values lazily instead of allocating the full list.",
  },
];

export default function DemoWorkspace() {
  const signedIn = useAuth((s) => Boolean(s.user));
  const sample = DEMO_MODULES.flatMap(m => m.lessons);
  const [modules, setModules] = useState(DEMO_MODULES);
  const [organizing, setOrganizing] = useState(false);
  const [selected, setSelected] = useState(sample.map(l => l.id));
  const [title, setTitle] = useState("My Python module");
  const allLessons = modules.flatMap(m => m.lessons);
  const [activeId, setActiveId] = useState(allLessons[0].id);
  const [completed, setCompleted] = useState<string[]>([allLessons[0].id]);
  const [cardIdx, setCardIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);

  const active = allLessons.find((l) => l.id === activeId) || allLessons[0];
  const pct = Math.round((completed.length / allLessons.length) * 100);
  const card = DEMO_CARDS[cardIdx];

  function toggleComplete(id: string) {
    setCompleted((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  return (
    <div className="lp-shell">
      <div className="demo row wrap justify-center !gap-3" role="status">
        <span>
          <strong>Interactive demo</strong> — sample Python curriculum
          stored temporarily in your browser only. Create an account to save
          your own courses and progress.
        </span>
        <Button asChild className="!min-h-[30px] !py-1 !text-xs">
          <Link to={signedIn ? "/" : "/signup"}>{signedIn ? "Open workspace" : "Create free account"}</Link>
        </Button>
      </div>

      <header className="lp-nav">
        <div className="lp-nav-inner">
          <div className="row !gap-4">
            <Link to="/welcome" aria-label="Currio home">
              <Logo />
            </Link>
            <Link
              to="/welcome"
              className="hidden sm:inline-flex items-center gap-1.5 text-xs muted hover:text-[var(--text)]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to landing page
            </Link>
          </div>
          <div className="row !gap-2">
            <Theme />
            <Button variant="secondary" asChild>
              <Link to={signedIn ? "/" : "/login"}>{signedIn ? "Workspace" : "Sign in"}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="page">
        {organizing ? (
          <form className="card stack" onSubmit={e => {
            e.preventDefault();
            const lessons = sample.filter(l => selected.includes(l.id));
            if (!lessons.length || !title.trim()) return;
            setModules([{title:title.trim(), lessons}]);
            setCompleted([]);
            setActiveId(lessons[0].id);
            setRevealed(false);
            setOrganizing(false);
          }}>
            <h1>Organize a sample playlist</h1>
            <label>Module title<input value={title} required maxLength={200} onChange={e => setTitle(e.target.value)} /></label>
            {sample.map(l => <label className="row" key={l.id}>
              <input type="checkbox" checked={selected.includes(l.id)} onChange={e =>
                setSelected(e.target.checked ? [...selected, l.id] : selected.filter(id => id !== l.id))} />
              {l.title} · {l.duration}
            </label>)}
            <div className="row wrap">
              <Button disabled={!selected.length || !title.trim()}>Build module and open first lesson</Button>
              <Button type="button" variant="secondary" onClick={() => setOrganizing(false)}>Cancel</Button>
            </div>
          </form>
        ) : <>
          <Button onClick={() => setOrganizing(true)}>Organize a sample playlist</Button>
        <div className="row wrap">
          <div className="grow">
            <h1>Example: Python Fundamentals &amp; APIs</h1>
            <small className="tabular">
              {completed.length} / {allLessons.length} preview lessons checked ·{" "}
              {pct}% · Not saved to any account
            </small>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setModules(DEMO_MODULES);
              setSelected(sample.map(l => l.id));
              setTitle("My Python module");
              setCompleted([sample[0].id]);
              setActiveId(sample[0].id);
              setRevealed(false);
              setCardIdx(0);
            }}
          >
            <RotateCcw />
            Reset preview
          </Button>
        </div>

        <progress value={pct} max={100} aria-label="Preview completion" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <aside className="lg:col-span-4 card stack">
            <h2>Curriculum</h2>
            {modules.map((m) => (
              <div className="stack !gap-1" key={m.title}>
                <small className="font-medium mt-1">{m.title}</small>
                {m.lessons.map((l) => {
                  const isDone = completed.includes(l.id);
                  const isCurrent = l.id === active.id;
                  return (
                    <button
                      type="button"
                      key={l.id}
                      onClick={() => setActiveId(l.id)}
                      className={
                        "row line !py-2 px-2 rounded-md text-left w-full " +
                        (isCurrent ? "bg-[var(--accent-soft)]" : "interactive")
                      }
                    >
                      {isDone ? (
                        <CheckCircle2 className="green w-4 h-4 shrink-0" />
                      ) : (
                        <Circle className="muted w-4 h-4 shrink-0" />
                      )}
                      <span className="text-sm grow truncate">{l.title}</span>
                      <small className="tabular">{l.duration}</small>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          <div className="lg:col-span-8 stack">
            <section className="card stack">
              <div
                className="rounded-lg border border-[var(--line)] aspect-video grid place-items-center p-6 text-center"
                style={{
                  background:
                    "linear-gradient(135deg, rgba(30,33,56,0.92), rgba(20,21,34,0.98))",
                }}
              >
                <div className="stack items-center !gap-2 max-w-md">
                  <PlayCircle className="w-11 h-11 text-[#BFAEED]" />
                  <h2 className="text-[#F4F2EA]">{active.title}</h2>
                  <p className="text-sm text-[#A1A1B5]">
                    Inside a signed-in Currio workspace, real YouTube playlists
                    play right here with automatic resume checkpoints.
                  </p>
                </div>
              </div>

              <div className="row wrap">
                <div className="grow">
                  <h3>{active.title}</h3>
                  <small className="tabular">Duration · {active.duration}</small>
                </div>
                <Button
                  variant={completed.includes(active.id) ? "secondary" : "default"}
                  onClick={() => toggleComplete(active.id)}
                >
                  <CheckCircle2 />
                  {completed.includes(active.id)
                    ? "Completed (local)"
                    : "Mark complete (local)"}
                </Button>
              </div>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="card stack">
                <div className="row">
                  <NotebookPen className="w-4 h-4 muted" />
                  <h3>Sample timestamped note</h3>
                </div>
                <p className="text-sm">
                  <span className="mono text-[var(--accent)]">
                    {active.timestamp}
                  </span>{" "}
                  {active.note}
                </p>
                <pre className="p-3 rounded-md border border-[var(--line)] bg-[var(--side)] overflow-x-auto">
                  <code className="text-xs">{active.code}</code>
                </pre>
              </section>

              <section className="card stack justify-between">
                <div className="stack !gap-2">
                  <div className="row">
                    <Layers className="w-4 h-4 muted" />
                    <h3>Sample flashcard</h3>
                    <span className="grow" />
                    <small className="tabular">
                      {cardIdx + 1} / {DEMO_CARDS.length}
                    </small>
                  </div>
                  <p className="text-sm font-medium text-[var(--text)]">
                    {card.q}
                  </p>
                  {revealed && (
                    <p className="text-sm pt-2 border-t border-[var(--line)]">
                      {card.a}
                    </p>
                  )}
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
                    onClick={() => {
                      setCardIdx((i) => (i + 1) % DEMO_CARDS.length);
                      setRevealed(false);
                    }}
                  >
                    Next card
                    <ArrowRight />
                  </Button>
                </div>
              </section>
            </div>
          </div>
        </div>
        </>}
      </main>
    </div>
  );
}
