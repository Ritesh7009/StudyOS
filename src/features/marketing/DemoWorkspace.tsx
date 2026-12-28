import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Layers,
  NotebookPen,

  RotateCcw,
} from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { useAuth } from "../../services/api";

import { courses, courseNames, readSubject, subjects } from "./sample";
import { Scene } from "./Scene";

export default function DemoWorkspace() {
  const signedIn = useAuth((s) => Boolean(s.user));
  const params = new URLSearchParams(location.search);
  const subject = readSubject(params.get("subject") ?? (params.get("lesson")?.startsWith("py-") ? "python" : null));
  const original = courses[subject];
  const sample = original.flatMap(m => m.lessons);
  const defaultTitle = subject === "python" ? "My Python module" : "My " + subjects[subject].toLowerCase() + " module";
  const [modules, setModules] = useState(original);
  const [organizing, setOrganizing] = useState(() => new URLSearchParams(location.search).get("organize") === "1");
  const [selected, setSelected] = useState(sample.map(l => l.id));
  const [title, setTitle] = useState(defaultTitle);
  const allLessons = modules.flatMap(m => m.lessons);
  const [activeId, setActiveId] = useState(() => {
    const requested = new URLSearchParams(location.search).get("lesson");
    return sample.find(l => l.id === requested)?.id ?? sample[0].id;
  });
  const [completed, setCompleted] = useState<string[]>([allLessons[0].id]);
  const [cardIdx, setCardIdx] = useState(() => allLessons.findIndex(l => l.id === activeId));
  const [revealed, setRevealed] = useState(false);

  const active = allLessons.find((l) => l.id === activeId) || allLessons[0];
  const pct = Math.round((completed.length / allLessons.length) * 100);
  const card = allLessons[cardIdx] ?? active;

  function toggleComplete(id: string) {
    setCompleted((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  return (
    <div className="lp-shell">
      <div className="demo row wrap justify-center !gap-3" role="status">
        <span>
          <strong>Interactive demo</strong> — Sample progress lasts until you leave this page.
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
            setCardIdx(0);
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
            <h1>{courseNames[subject]}</h1>
            <small className="tabular">
              {completed.length} / {allLessons.length} preview lessons checked ·{" "}
              {pct}% · Not saved to any account
            </small>
          </div>
          <Button
            variant="secondary"
            onClick={() => {
              setModules(original);
              setSelected(sample.map(l => l.id));
              setTitle(defaultTitle);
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
                      onClick={() => {
                        setActiveId(l.id);
                        setCardIdx(allLessons.indexOf(l));
                        setRevealed(false);
                      }}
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
              {active.code ? (
                <pre className="sample-snippet"><code>{active.code}</code></pre>
              ) : (
                <Scene key={active.id} subject={subject} lesson={active} />
              )}
              {active.practice && <p><strong>Try it yourself</strong> · {active.practice}</p>}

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
              </section>

              <section className="card stack justify-between">
                <div className="stack !gap-2">
                  <div className="row">
                    <Layers className="w-4 h-4 muted" />
                    <h3>Sample flashcard</h3>
                    <span className="grow" />
                    <small className="tabular">
                      {cardIdx + 1} / {allLessons.length}
                    </small>
                  </div>
                  <p className="text-sm font-medium text-[var(--text)]">
                    {card.question}
                  </p>
                  {revealed && (
                    <p className="text-sm pt-2 border-t border-[var(--line)]">
                      {card.note}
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
                      setCardIdx((i) => (i + 1) % allLessons.length);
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
