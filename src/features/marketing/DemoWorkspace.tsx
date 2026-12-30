import { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigationType, useSearchParams } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Circle,
  Code2,
  FileCode2,
  Layers,
  ListChecks,
  NotebookPen,
  PanelLeft,
  RotateCcw,
  RotateCw,
  X,
} from "lucide-react";
import { Logo, Theme } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { FlipCard, ProgressRing, SPRING_SNAPPY } from "../../components/ui/Motion";
import {
  Checkbox,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/primitives";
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
import "./demo.css";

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
  const [revealOnEntry] = useState(
    () => navigationType === "PUSH" && location.state?.revealDemo === true,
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
  const [revealed, setRevealed] = useState(false);
  const [notesByLesson, setNotesByLesson] = useState<Record<string, string>>({});
  const [companionTab, setCompanionTab] = useState<"note" | "card" | "practice">("note");
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Keep URL synced so direct links and refresh restore subject, lesson & organize state
  useEffect(() => {
    const next = new URLSearchParams();
    next.set("subject", subject);
    if (organizing) next.set("organize", "1");
    else next.set("lesson", activeId);
    setParams(next, { replace: true });
  }, [subject, activeId, organizing, setParams]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const activeIdx = Math.max(
    0,
    allLessons.findIndex((l) => l.id === activeId),
  );
  const active = allLessons[activeIdx] || allLessons[0];
  const pct = allLessons.length
    ? Math.round((completed.filter((id) => allLessons.some((l) => l.id === id)).length / allLessons.length) * 100)
    : 0;
  const doneCount = completed.filter((id) => allLessons.some((l) => l.id === id)).length;
  const card = allLessons[cardIdx % Math.max(1, allLessons.length)] ?? active;
  const noteValue = notesByLesson[active.id] ?? active.note;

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

  const outlineContent = (
    <>
      <div className="dm-course-head">
        <ProgressRing value={pct} size={46} stroke={4} label="Preview completion">
          <span className="text-[11px] font-mono">{pct}%</span>
        </ProgressRing>
        <div className="min-w-0 grow">
          <h1 className="truncate">{courseNames[subject]}</h1>
          <small className="tabular">
            {doneCount} of {allLessons.length} completed
          </small>
        </div>
        <button
          type="button"
          className="dm-drawer-close"
          aria-label="Close lessons drawer"
          onClick={() => setDrawerOpen(false)}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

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
                className={"dm-lesson-btn" + (isCurrent ? " is-active" : "")}
              >
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[var(--green)]" />
                ) : (
                  <Circle className="w-4 h-4 shrink-0 opacity-50" />
                )}
                <span className="grow truncate">{l.title}</span>
                <small className="font-mono tabular">{l.duration}</small>
              </button>
            );
          })}
        </div>
      ))}
    </>
  );

  return (
    <div className={revealOnEntry ? "dm-shell dm-reveal" : "dm-shell"}>
      <div className="dm-banner" role="status">
        <span>
          <strong>Interactive demo</strong> · Temporary changes only—nothing is saved to an account.
        </span>
        <Link
          to={signedIn ? "/courses/import?method=playlist" : "/signup?next=%2Fcourses%2Fimport%3Fmethod%3Dplaylist"}
          className="link font-semibold"
        >
          {signedIn ? "Import your own playlist →" : "Save your own courses free →"}
        </Link>
      </div>

      <header className="dm-topbar">
        <div className="dm-topbar-left">
          <Link to="/welcome" aria-label="Currio home" className="shrink-0">
            <Logo />
          </Link>
          <Link
            to="/welcome"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs muted hover:text-[var(--text)] whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Overview
          </Link>
        </div>

        <div className="dm-subject-bar" role="group" aria-label="Switch demo subject">
          {(Object.keys(subjects) as Subject[]).map((key) => {
            const isCurrent = key === subject;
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
                    transition={SPRING_SNAPPY}
                    className="dm-subject-bg"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{subjects[key]}</span>
              </button>
            );
          })}
        </div>

        <div className="dm-topbar-right">
          {!organizing && (
            <>
              <Button
                variant="secondary"
                className="hidden md:inline-flex"
                onClick={() => setOrganizing(true)}
              >
                <ListChecks />
                Organize playlist
              </Button>
              <Button
                variant="ghost"
                title="Reset demo state"
                aria-label="Reset preview"
                onClick={() => {
                  setModules(original);
                  setOrgList(sample);
                  setSelected(sample.map((l) => l.id));
                  setTitle(defaultTitle);
                  setCompleted([sample[0].id]);
                  setActiveId(sample[0].id);
                  setRevealed(false);
                  setCardIdx(0);
                  setNotesByLesson({});
                }}
              >
                <RotateCcw />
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

      {organizing ? (
        <main className="dm-organize-wrap">
          <form
            className="dm-organize-card"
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
            <div>
              <h1 className="text-xl font-semibold">Organize sample playlist</h1>
              <p className="text-sm mt-1">
                Choose the lessons you want to keep and reorder them into a
                clean module.
              </p>
            </div>
            <label>
              Module title
              <input
                value={title}
                required
                maxLength={200}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>
            <div className="row justify-between text-xs muted tabular">
              <span>{selectedLessons.length} of {orgList.length} selected</span>
              <span>Total {formatTotal(selectedSeconds)}</span>
            </div>
            <div className="stack !gap-2">
              {orgList.map((l, idx) => {
                const isChecked = selected.includes(l.id);
                return (
                  <div className="dm-org-row" key={l.id}>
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
                  </div>
                );
              })}
            </div>
            <div className="row wrap">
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
          </form>
        </main>
      ) : (
        <main className={"dm-room" + (drawerOpen ? " is-drawer-open" : "")}>
          {drawerOpen && (
            <button
              type="button"
              className="dm-drawer-scrim"
              aria-label="Close lessons drawer"
              onClick={() => setDrawerOpen(false)}
            />
          )}

          {/* Desktop sidebar / Mobile slide-over drawer */}
          <aside className="dm-outline" aria-label="Course curriculum">
            {outlineContent}
          </aside>

          {/* Center Cinema / Code Stage */}
          <section className="dm-stage">
            <div className="dm-mobile-bar">
              <Button
                type="button"
                variant="secondary"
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

            <div className="dm-media-frame">
              {active.code ? (
                <div className="dm-code-frame">
                  <div className="dm-code-head">
                    <FileCode2 className="w-4 h-4 text-[#a298ff]" />
                    <span>{active.file || "lesson.py"}</span>
                  </div>
                  <pre>
                    <code>{active.code}</code>
                  </pre>
                </div>
              ) : (
                <Scene key={active.id} subject={subject} lesson={active} />
              )}
            </div>

            <div className="dm-stage-head">
              <div>
                <small className="font-mono tabular text-[var(--accent)]">
                  Lesson {activeIdx + 1} of {allLessons.length} · {active.duration}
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

            <div className="stack !gap-2">
              <p className="text-sm text-[var(--muted)] leading-relaxed">
                {active.note}
              </p>
              {active.practice && (
                <div className="pt-2">
                  <strong className="text-sm">Try it yourself</strong>
                  <p className="text-sm text-[var(--muted)] mt-0.5">{active.practice}</p>
                </div>
              )}
            </div>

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
              </Button>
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
              </Button>
            </div>
          </section>

          {/* Right Companion Panel with Radix Tabs */}
          <aside className="dm-companion" aria-label="Lesson companion tools">
            <Tabs
              value={companionTab}
              onValueChange={(v) => setCompanionTab(v as "note" | "card" | "practice")}
            >
              <TabsList variant="underline" className="w-full">
                <TabsTrigger value="note">
                  <NotebookPen className="w-3.5 h-3.5 inline mr-1.5" />
                  Note
                </TabsTrigger>
                <TabsTrigger value="card">
                  <Layers className="w-3.5 h-3.5 inline mr-1.5" />
                  Flashcard
                </TabsTrigger>
                <TabsTrigger value="practice">
                  <Code2 className="w-3.5 h-3.5 inline mr-1.5" />
                  Prompt
                </TabsTrigger>
              </TabsList>

              <TabsContent value="note" className="mt-4 stack !gap-3">
                <div className="flex items-center justify-between">
                  <strong className="text-xs font-semibold">Timestamped note</strong>
                  <span className="font-mono text-xs text-[var(--accent)]">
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
                <small>Edits stay in this demo tab until you refresh or leave.</small>
              </TabsContent>

              <TabsContent value="card" className="mt-4 stack !gap-3">
                <div className="flex items-center justify-between">
                  <strong className="text-xs font-semibold">Active recall</strong>
                  <small className="font-mono tabular">
                    {(cardIdx % Math.max(1, allLessons.length)) + 1} / {allLessons.length}
                  </small>
                </div>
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
                      <p className="text-sm font-medium text-[var(--text)]">
                        {card.question}
                      </p>
                      <small>Click card or Show answer to reveal</small>
                    </div>
                  }
                  back={
                    <div className="dm-card-face is-back">
                      <div className="flex items-center justify-between">
                        <small className="text-[var(--accent)]">Answer</small>
                        <RotateCw className="w-3.5 h-3.5 text-[var(--accent)]" />
                      </div>
                      <p className="text-sm text-[var(--text)]">{card.note}</p>
                      <small>Click to flip back</small>
                    </div>
                  }
                />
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
              </TabsContent>

              <TabsContent value="practice" className="mt-4 stack !gap-3">
                <strong className="text-xs font-semibold">Lesson exercise</strong>
                <p className="text-sm text-[var(--muted)] leading-relaxed">
                  {active.practice ||
                    "Summarize the main takeaway in two sentences and link it back to the timestamp above."}
                </p>
                <Button
                  variant="secondary"
                  onClick={() => setCompanionTab("note")}
                >
                  Draft answer in Notes
                </Button>
              </TabsContent>
            </Tabs>
          </aside>
        </main>
      )}
    </div>
  );
}
