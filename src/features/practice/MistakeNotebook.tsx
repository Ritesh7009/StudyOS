import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove, download } from "../../services/api";
import { Button } from "../../components/ui/button";
import { classifyAppError } from "../../lib/format";
import { Modal, values } from "../../components/ui/common";
import { ScheduleActionButton, SplitCardAccordion } from "../../components/ui/flagship";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import PracticeSectionNav from "../../components/layout/PracticeSectionNav";
import {
  MISTAKE_CATEGORIES,
  formatMistakesMarkdown,
  mistakeFingerprint,
} from "../../lib/mistakeHelpers";
import { studyToday } from "../../lib/date";
import type { Deck, MistakeCategory, MistakeItem, Summary } from "../../types";

function MistakeForm({
  initial,
  courses,
  close,
}: {
  initial?: MistakeItem;
  courses: Summary[];
  close: () => void;
}) {
  const [category, setCategory] = useState<MistakeCategory>(
    initial?.category || "Conceptual misunderstanding",
  );
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      title={initial ? "Edit mistake" : "Log a mistake"}
      close={close}
      wide
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          const title = String(d.title || "").trim();
          if (!title) return;
          const cat = (d.category as MistakeCategory) || "Other";
          const payload = {
            title,
            question: String(d.question || ""),
            attempted_answer: String(d.attempted_answer || ""),
            correct_answer: String(d.correct_answer || ""),
            explanation: String(d.explanation || ""),
            category: cat,
            custom_category: cat === "Other" ? String(d.custom_category || "") : "",
            course_id: d.course_id || null,
            lesson_id: d.lesson_id || null,
            practice_id: initial?.practice_id || null,
            topic: String(d.topic || "").trim(),
            difficulty: String(d.difficulty || "Medium"),
            confidence: (["low", "medium", "high"].includes(String(d.confidence))
              ? d.confidence
              : "low") as "low" | "medium" | "high",
            next_review: d.next_review || null,
            resolved: initial ? initial.resolved : false,
            fingerprint: mistakeFingerprint({
              title,
              topic: String(d.topic || ""),
              practice_id: initial?.practice_id || null,
              category: cat,
            }),
          };
          setBusy(true);
          const ok = await save(
            initial ? "mistakes/" + initial.id : "mistakes",
            payload,
            initial ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) {
            toast.success(initial ? "Mistake updated" : "Added to Mistake Notebook");
            close();
          }
        }}
      >
        <label>
          Problem or question title
          <input
            name="title"
            required
            autoFocus
            maxLength={240}
            defaultValue={initial?.title}
            placeholder="e.g. Two Sum — duplicate index edge case"
          />
        </label>
        <div className="pair">
          <label>
            Mistake category
            <select
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value as MistakeCategory)}
            >
              {MISTAKE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          {category === "Other" ? (
            <label>
              Custom category
              <input
                name="custom_category"
                maxLength={80}
                defaultValue={initial?.custom_category}
                placeholder="e.g. Misread prompt, timing"
              />
            </label>
          ) : (
            <label>
              Topic
              <input
                name="topic"
                maxLength={80}
                defaultValue={initial?.topic}
                placeholder="e.g. Arrays, FastAPI, Composition"
              />
            </label>
          )}
        </div>
        {category === "Other" && (
          <label>
            Topic
            <input
              name="topic"
              maxLength={80}
              defaultValue={initial?.topic}
              placeholder="e.g. Arrays, Photography, Exam prep"
            />
          </label>
        )}
        <div className="pair">
          <label>
            Difficulty
            <select
              name="difficulty"
              defaultValue={initial?.difficulty || "Medium"}
            >
              <option>Easy</option>
              <option>Medium</option>
              <option>Hard</option>
            </select>
          </label>
          <label>
            Confidence
            <select
              name="confidence"
              defaultValue={initial?.confidence || "low"}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <div className="pair">
          <label>
            Related course (optional)
            <select
              name="course_id"
              defaultValue={initial?.course_id || ""}
            >
              <option value="">None</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <label>
            Next review date
            <input
              type="date"
              name="next_review"
              defaultValue={initial?.next_review || studyToday()}
            />
          </label>
        </div>
        <label>
          Original question / prompt
          <textarea
            name="question"
            rows={2}
            maxLength={5000}
            defaultValue={initial?.question}
            placeholder="What was asked?"
          />
        </label>
        <div className="pair">
          <label>
            My attempted answer
            <textarea
              name="attempted_answer"
              rows={3}
              maxLength={20000}
              defaultValue={initial?.attempted_answer}
              placeholder="What went wrong or what you tried…"
            />
          </label>
          <label>
            Correct answer / reference
            <textarea
              name="correct_answer"
              rows={3}
              maxLength={20000}
              defaultValue={initial?.correct_answer}
              placeholder="Working approach or solution…"
            />
          </label>
        </div>
        <label>
          Key takeaway / explanation
          <textarea
            name="explanation"
            rows={2}
            maxLength={5000}
            defaultValue={initial?.explanation}
            placeholder="How will you avoid repeating this mistake?"
          />
        </label>
        <div className="row justify-end !gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button disabled={busy}>
            {busy ? "Saving…" : initial ? "Save changes" : "Add mistake"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function MistakeNotebook() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { data, error, refetch, isFetching } = useData<MistakeItem[]>("mistakes");
  const courses = useData<Summary[]>("courses");
  const decks = useData<Deck[]>("decks");

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<"unresolved" | "due" | "resolved" | "all">("unresolved");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [courseFilter, setCourseFilter] = useState("all");
  const [editing, setEditing] = useState<MistakeItem | "new" | null>(null);
  const [busyId, setBusyId] = useState("");
  const [rowBusy, setRowBusy] = useState<Record<string, boolean>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [missingItemNotice, setMissingItemNotice] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});

  const requestedItem = searchParams.get("item") || "";
  useEffect(() => {
    if (!data || !requestedItem) return;
    const found = data.find((m) => m.id === requestedItem);
    if (found) {
      setQuery("");
      setStatus("all");
      setCategoryFilter("all");
      setCourseFilter("all");
      setFocusedItemId(found.id);
      setMissingItemNotice(null);
    } else {
      setFocusedItemId(null);
      setMissingItemNotice("The linked mistake entry could not be found or was deleted.");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    setSearchParams(next, { replace: true });
  }, [data, requestedItem, searchParams, setSearchParams]);

  useEffect(() => {
    if (!focusedItemId) return;
    const el = itemRefs.current[focusedItemId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  }, [focusedItemId, data]);

  const today = studyToday();

  const filtered = useMemo(() => {
    const list = data || [];
    const q = query.trim().toLowerCase();
    return list.filter((m) => {
      if (status === "unresolved" && m.resolved) return false;
      if (status === "resolved" && !m.resolved) return false;
      if (status === "due" && (m.resolved || !m.next_review || m.next_review > today)) return false;
      if (categoryFilter !== "all" && m.category !== categoryFilter) return false;
      if (courseFilter !== "all" && m.course_id !== courseFilter) return false;
      if (!q) return true;
      return `${m.title} ${m.topic} ${m.question} ${m.explanation} ${m.custom_category}`
        .toLowerCase()
        .includes(q);
    }).sort((a,b)=>Number(a.resolved)-Number(b.resolved) || (a.next_review || "z").localeCompare(b.next_review || "z"));
  }, [data, query, status, categoryFilter, courseFilter, today]);

  async function createFlashcard(m: MistakeItem) {
    setBusyId(m.id);
    try {
      let deckId = decks.data?.[0]?.id;
      if (!deckId) {
        const created = await save<Deck>("decks", {
          title: "Mistake Review",
          description: "Flashcards created from the Mistake Notebook.",
          course_id: m.course_id || null,
          tags: "mistakes",
        });
        deckId = created?.id;
      }
      if (!deckId) return;
      const saved = await save("cards", {
        deck_id: deckId,
        lesson_id: m.lesson_id || null,
        kind: "concept",
        front: `${m.title}\n\n${m.question || "What was the mistake to avoid?"}`.slice(0, 5000),
        back: [m.correct_answer, m.explanation]
          .filter(Boolean)
          .join("\n\n") || "Review this entry in your Mistake Notebook.",
      });
      if (saved) toast.success("Flashcard added to Revision");
    } finally {
      setBusyId("");
    }
  }

  async function toggleResolved(m: MistakeItem) {
    if (rowBusy[m.id]) return;
    const nextResolved = !m.resolved;
    setRowBusy((prev) => ({ ...prev, [m.id]: true }));
    setRowError((prev) => {
      if (!prev[m.id]) return prev;
      const copy = { ...prev };
      delete copy[m.id];
      return copy;
    });
    try {
      const ok = await save("mistakes/" + m.id, { resolved: nextResolved }, "PATCH");
      if (!ok) {
        setRowError((prev) => ({
          ...prev,
          [m.id]: `Could not ${nextResolved ? "resolve" : "reopen"} this entry. Please retry.`,
        }));
        return;
      }
      toast.success(nextResolved ? "Mistake marked resolved" : "Mistake reopened");
    } finally {
      setRowBusy((prev) => {
        const copy = { ...prev };
        delete copy[m.id];
        return copy;
      });
    }
  }

  if (error) {
    const info = classifyAppError(
      error,
      "We couldn't load your mistakes. Please try again.",
    );
    return (
      <section className="card stack" role="alert">
        <div className="row !gap-2">
          <AlertCircle className="w-4 h-4 text-[var(--amber)] shrink-0" />
          <strong>{info.message}</strong>
        </div>
        <p className="text-sm muted">{info.recovery}</p>
        <div className="row wrap !gap-2">
          <Button
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RotateCcw />
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
        {info.code && (
          <details className="text-xs muted">
            <summary className="cursor-pointer">Technical details</summary>
            <p className="mt-1 font-mono">Reference code: {info.code}</p>
          </details>
        )}
      </section>
    );
  }

  if (!data || !courses.data) return <ListPageSkeleton kind="practice" />;

  const unresolvedCount = data.filter((m) => !m.resolved).length;
  const dueCount = data.filter((m) => !m.resolved && m.next_review && m.next_review <= today).length;

  return (
    <section className="stack">
      <div className="row wrap !gap-3">
        <div className="grow stack !gap-0.5">
          <h2>Mistake Notebook</h2>
          <small className="muted tabular">
            {unresolvedCount} unresolved · {dueCount} due for review · {data.length} total
          </small>
        </div>
        {data.length > 0 && (
          <ScheduleActionButton
            variant="secondary"
            idleLabel="Export Markdown"
            doneLabel="Exported"
            icon={<Download className="w-4 h-4" aria-hidden="true" />}
            onAction={() => {
              download("currio-mistakes.md", formatMistakesMarkdown(data));
            }}
          />
        )}
        <Button onClick={() => setEditing("new")}>
          <Plus />
          Add mistake
        </Button>
      </div>

      <PracticeSectionNav />

      {data.length>0 && <div className="study-summary" role="group" aria-label="Mistake review">
        {([["due","Due today or earlier",dueCount],["unresolved","Open",unresolvedCount],
          ["resolved","Resolved",data.length-unresolvedCount],["all","Total",data.length]] as const)
          .map(([key,name,n])=><button key={key} aria-pressed={status===key} onClick={()=>{
            setStatus(key); setQuery(""); setCategoryFilter("all"); setCourseFilter("all");
          }}>{name}<strong>{n}</strong></button>)}
      </div>}
      {missingItemNotice && (
        <div className="card row wrap !gap-2" role="status">
          <span className="grow text-sm">{missingItemNotice}</span>
          <Button variant="ghost" onClick={() => setMissingItemNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      <div className="row wrap !gap-2">
        <span className="input grow min-w-[200px]">
          <Search />
          <input
            type="search"
            aria-label="Search mistakes"
            placeholder="Search title, topic, or takeaway…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </span>
        <select
          aria-label="Filter mistake status"
          value={status}
          onChange={(e) => setStatus(e.target.value as typeof status)}
        >
          <option value="unresolved">Unresolved</option>
          <option value="due">Due for review</option>
          <option value="resolved">Resolved</option>
          <option value="all">All</option>
        </select>
        <select
          aria-label="Filter mistake category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          {MISTAKE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        {courses.data.length > 0 && (
          <select
            aria-label="Filter mistake course"
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
          >
            <option value="all">All courses</option>
            {courses.data.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="card stack">
          <p className="text-sm muted">
            {data.length === 0
              ? "No mistakes logged yet. Record tricky DSA edge cases, missed quiz questions, or concepts to revisit."
              : "No mistakes match the current filters."}
          </p>
          {data.length === 0 && (
            <div className="row">
              <Button variant="secondary" onClick={() => setEditing("new")}>
                <Plus />
                Log your first mistake
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="stack !gap-2">
          {filtered.map((m, idx) => {
            const course = courses.data?.find((c) => c.id === m.course_id);
            const catLabel =
              m.category === "Other" && m.custom_category
                ? m.custom_category
                : m.category;
            const isFocused = focusedItemId === m.id;
            const isOpen = openIds[m.id] ?? (idx === 0 || isFocused);
            return (
              <div
                key={m.id}
                ref={(node) => {
                  itemRefs.current[m.id] = node;
                }}
                tabIndex={-1}
                data-focused-item={isFocused ? "true" : undefined}
                className="outline-none min-w-0"
              >
                <SplitCardAccordion
                  open={isOpen}
                  highlighted={isFocused}
                  onToggle={() =>
                    setOpenIds((prev) => ({ ...prev, [m.id]: !isOpen }))
                  }
                  header={
                    <div className="stack !gap-1 min-w-0">
                      <div className="row wrap !gap-2">
                        <h3 className="text-base m-0">{m.title}</h3>
                        <small className="muted">
                          {m.resolved ? "Resolved" : "Unresolved"}
                        </small>
                      </div>
                      <small className="muted">
                        {[
                          catLabel,
                          m.topic,
                          m.difficulty,
                          `Confidence: ${m.confidence}`,
                          m.next_review ? `Review: ${m.next_review}` : "",
                          course ? course.title : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    </div>
                  }
                >
                  <div className="row wrap !gap-1.5">
                    <Button
                      variant="ghost"
                      disabled={busyId === m.id || Boolean(rowBusy[m.id])}
                      onClick={() => createFlashcard(m)}
                      title="Create flashcard in Revision"
                    >
                      <Layers />
                      Flashcard
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={Boolean(rowBusy[m.id])}
                      onClick={() => void toggleResolved(m)}
                    >
                      {m.resolved ? <RotateCcw /> : <CheckCircle2 />}
                      {rowBusy[m.id]
                        ? "Saving…"
                        : m.resolved
                          ? "Reopen"
                          : "Mark resolved"}
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={Boolean(rowBusy[m.id])}
                      aria-label={`Edit ${m.title}`}
                      onClick={() => setEditing(m)}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={Boolean(rowBusy[m.id])}
                      aria-label={`Delete ${m.title}`}
                      onClick={() =>
                        remove("mistakes/" + m.id, m.title, {
                          title: "Delete mistake entry?",
                          description:
                            "Removes this entry from your Mistake Notebook.",
                          confirmLabel: "Delete mistake",
                        })
                      }
                    >
                      <Trash2 />
                    </Button>
                  </div>
                  {rowError[m.id] && (
                    <small role="alert" className="text-[var(--danger)]">
                      {rowError[m.id]}
                    </small>
                  )}

                  <div className="mistake-review stack">
                  {m.question && (
                    <p className="text-sm m-0">
                      <strong>Question:</strong> {m.question}
                    </p>
                  )}
                  {(m.attempted_answer || m.correct_answer) && (
                    <div className="pair text-sm">
                      {m.attempted_answer && (
                        <div className="card !p-3 stack !gap-1">
                          <small className="uppercase tracking-wider muted">
                            My attempt
                          </small>
                          <pre className="whitespace-pre-wrap font-mono text-xs m-0">
                            {m.attempted_answer}
                          </pre>
                        </div>
                      )}
                      {m.correct_answer && (
                        <div className="card !p-3 stack !gap-1">
                          <small className="uppercase tracking-wider muted">
                            Reference answer
                          </small>
                          <pre className="whitespace-pre-wrap font-mono text-xs m-0">
                            {m.correct_answer}
                          </pre>
                        </div>
                      )}
                    </div>
                  )}
                  {m.explanation && (
                    <p className="text-sm muted m-0">
                      <strong>Takeaway:</strong> {m.explanation}
                    </p>
                  )}
                  </div>
                  <div className="row wrap !gap-3 text-xs">
                    {m.course_id && m.lesson_id && (
                      <Link
                        className="link"
                        to={`/courses/${m.course_id}/learn/${m.lesson_id}`}
                      >
                        Open related lesson
                      </Link>
                    )}
                    {m.practice_id && (
                      <Link
                        className="link"
                        to={"/practice?item=" + encodeURIComponent(m.practice_id)}
                      >
                        Retry in Practice
                      </Link>
                    )}
                  </div>
                </SplitCardAccordion>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <MistakeForm
          initial={editing === "new" ? undefined : editing}
          courses={courses.data}
          close={() => setEditing(null)}
        />
      )}
    </section>
  );
}
