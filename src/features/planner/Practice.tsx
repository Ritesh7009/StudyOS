import { useState } from "react";
import { Trash2, Plus, CheckCircle2, XCircle, Code2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import { save, useData, remove } from "../../services/api";
import { Render } from "../notes/Notes";
import type { AttemptItem, Lesson, PracticeItem } from "../../types";

const PRACTICE_KINDS = [
  "Coding exercise",
  "Multiple choice",
  "True/False",
  "Short answer",
  "Assignment",
  "Project milestone",
];

function CodingArea({ item }: { item: PracticeItem }) {
  const [code, setCode] = useState(item.draft_code || item.starter_code || "");
  const [busy, setBusy] = useState(false);

  return (
    <div className="stack">
      <div className="row wrap">
        <small className="font-mono uppercase">{item.language || "code"}</small>
        <span className="grow" />
        <small>Draft saved locally &amp; on server — code is never executed server-side.</small>
      </div>
      {item.examples && (
        <div className="text-sm">
          <strong>Examples:</strong>
          <Render body={item.examples} />
        </div>
      )}
      {item.constraints && (
        <small>
          <strong>Constraints:</strong> {item.constraints}
        </small>
      )}
      <textarea
        className="code-editor"
        rows={8}
        spellCheck={false}
        aria-label={"Code editor for " + item.title}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab") {
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const next = code.slice(0, start) + "  " + code.slice(end);
            setCode(next);
            requestAnimationFrame(() => el.setSelectionRange(start + 2, start + 2));
          }
        }}
      />
      <div className="row wrap">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            if (await save("practice/" + item.id, { draft_code: code }, "PATCH"))
              toast.success("Code draft saved");
            setBusy(false);
          }}
        >
          Save draft
        </Button>
        <Button
          disabled={busy || !code.trim()}
          onClick={async () => {
            setBusy(true);
            await save("practice/" + item.id, { draft_code: code }, "PATCH", false);
            const res = await save<AttemptItem>("attempts", {
              practice_id: item.id,
              answer: code,
            });
            setBusy(false);
            if (res) toast.success("Solution snapshot recorded");
          }}
        >
          Submit snapshot
        </Button>
      </div>
    </div>
  );
}

export default function Practice({ lesson }: { lesson?: Lesson }) {
  const [add, setAdd] = useState(false);
  const [filterKind, setFilterKind] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "done">("all");
  const [createKind, setCreateKind] = useState("Coding exercise");

  const { data, error } = useData<PracticeItem[]>("practice?limit=500");
  const attempts = useData<AttemptItem[]>("attempts?limit=500");

  const items = data?.filter((t) => {
    if (lesson) {
      return (
        t.lesson_id === lesson.id ||
        (!t.lesson_id && t.module_id === lesson.module_id)
      );
    }
    if (filterKind && t.kind !== filterKind) return false;
    if (statusFilter === "open" && t.done) return false;
    if (statusFilter === "done" && !t.done) return false;
    return true;
  });

  return (
    <div className="stack">
      <div className="row wrap">
        {lesson ? (
          <h3 className="grow">Practice</h3>
        ) : (
          <div className="grow">
            <h1>Practice &amp; Coding Workspace</h1>
            <p className="text-sm">
              Quizzes are graded server-side; coding exercises store drafts without remote execution.
            </p>
          </div>
        )}
        <Button onClick={() => setAdd(true)}>
          <Plus />
          Add practice
        </Button>
      </div>

      {!lesson && (
        <div className="filters">
          <select
            aria-label="Filter practice type"
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
          >
            <option value="">All types</option>
            {PRACTICE_KINDS.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
          <select
            aria-label="Filter practice status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "open" | "done")
            }
          >
            <option value="all">All statuses</option>
            <option value="open">Incomplete</option>
            <option value="done">Completed</option>
          </select>
        </div>
      )}

      {!items ? (
        <Loading error={error} />
      ) : !items.length ? (
        <div className="card stack">
          <div className="row">
            <Code2 className="w-4 h-4" />
            <h3>No practice items yet</h3>
          </div>
          <p className="text-sm">
            Create quizzes, short-answer drills, coding exercises, or project checklists.
          </p>
        </div>
      ) : (
        items.map((t) => {
          const history =
            attempts.data?.filter((a) => a.practice_id === t.id) || [];
          const objective =
            t.kind === "Multiple choice" || t.kind === "True/False";
          const choices =
            t.kind === "True/False" ? ["True", "False"] : t.options || [];

          return (
            <article className="card stack" key={t.id}>
              <div className="row wrap">
                <label className="row grow min-w-0">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() =>
                      save("practice/" + t.id, { done: !t.done }, "PATCH")
                    }
                  />
                  <span className={"font-medium " + (t.done ? "line-through" : "")}>
                    {t.title}
                  </span>
                </label>
                <small>
                  {[t.kind, t.topic].filter(Boolean).join(" · ")}
                </small>
                <Icon
                  title="Delete practice"
                  onClick={() => remove("practice/" + t.id, t.title)}
                >
                  <Trash2 />
                </Icon>
              </div>

              {t.kind === "Coding exercise" ? (
                <CodingArea item={t} />
              ) : t.kind === "Project milestone" && t.checklist?.length > 0 ? (
                <div className="stack">
                  {t.checklist.map((step) => (
                    <label className="row line text-sm" key={step.id}>
                      <input
                        type="checkbox"
                        checked={step.done}
                        onChange={() => {
                          const updated = t.checklist.map((x) =>
                            x.id === step.id ? { ...x, done: !x.done } : x,
                          );
                          const allDone = updated.every((x) => x.done);
                          void save(
                            "practice/" + t.id,
                            { checklist: updated, done: allDone },
                            "PATCH",
                          );
                        }}
                      />
                      <span className={step.done ? "line-through" : ""}>
                        {step.text}
                      </span>
                    </label>
                  ))}
                </div>
              ) : objective && choices.length > 0 ? (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const ans = values(e.currentTarget).answer;
                    const res = await save<AttemptItem>("attempts", {
                      practice_id: t.id,
                      answer: ans,
                    });
                    if (res) {
                      if (res.correct === true) toast.success(res.feedback || "Correct");
                      else if (res.correct === false) toast.error(res.feedback || "Incorrect");
                      else toast.info(res.feedback || "Answer recorded");
                    }
                  }}
                >
                  <div className="stack">
                    {choices.map((opt) => (
                      <label className="row line text-sm" key={opt}>
                        <input type="radio" name="answer" value={opt} required />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                  <Button variant="secondary">Check answer</Button>
                </form>
              ) : (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const f = e.currentTarget;
                    if (
                      await save("attempts", {
                        practice_id: t.id,
                        answer: values(f).answer,
                      })
                    )
                      f.reset();
                  }}
                >
                  <textarea
                    name="answer"
                    aria-label="Answer"
                    required
                    rows={3}
                    placeholder="Record your answer or reflection…"
                  />
                  <Button variant="secondary">Save attempt</Button>
                </form>
              )}

              {history.length > 0 && (
                <details>
                  <summary className="text-xs tabular">
                    Attempt history ({history.length})
                  </summary>
                  <div className="stack mt-2">
                    {history.slice(0, 5).map((a) => (
                      <div className="line row wrap text-xs" key={a.id}>
                        {a.correct === true ? (
                          <CheckCircle2 className="w-3.5 h-3.5 green shrink-0" />
                        ) : a.correct === false ? (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        ) : null}
                        <span className="grow truncate font-mono">
                          {a.answer}
                        </span>
                        <small>{a.feedback || new Date(a.created_at).toLocaleString()}</small>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {t.explanation && (
                <details>
                  <summary className="text-xs">Explanation</summary>
                  <div className="mt-2 text-sm">
                    <Render body={t.explanation} />
                  </div>
                </details>
              )}
            </article>
          );
        })
      )}

      {add && (
        <Modal title="Add practice item" close={() => setAdd(false)} wide>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const d = values(e.currentTarget);
              const options =
                d.kind === "True/False"
                  ? ["True", "False"]
                  : (d.options_raw || "")
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean);
              const checklist = (d.checklist_raw || "")
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean)
                .map((text) => ({ id: crypto.randomUUID(), text, done: false }));
              if (
                await save("practice", {
                  title: d.title,
                  kind: d.kind,
                  topic: d.topic || "",
                  explanation: d.explanation || "",
                  options,
                  correct_answer: d.correct_answer || "",
                  language: d.language || "",
                  starter_code: d.starter_code || "",
                  examples: d.examples || "",
                  constraints: d.constraints || "",
                  checklist,
                  module_id: lesson?.module_id || null,
                  lesson_id: lesson ? (d.scope ? null : lesson.id) : null,
                })
              )
                setAdd(false);
            }}
          >
            <div className="pair">
              <label>
                Type
                <select
                  name="kind"
                  value={createKind}
                  onChange={(e) => setCreateKind(e.target.value)}
                >
                  {PRACTICE_KINDS.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
              </label>
              <label>
                Topic (for mastery tracking)
                <input name="topic" placeholder="e.g. AsyncIO, SQL Joins" />
              </label>
            </div>
            <label>
              Prompt or question
              <textarea name="title" rows={2} required />
            </label>

            {createKind === "Multiple choice" && (
              <>
                <label>
                  Options (one per line)
                  <textarea
                    name="options_raw"
                    rows={4}
                    required
                    placeholder={"O(1)\nO(log n)\nO(n)\nO(n log n)"}
                  />
                </label>
                <label>
                  Correct answer (exact match, kept server-side)
                  <input name="correct_answer" required placeholder="O(log n)" />
                </label>
              </>
            )}

            {createKind === "True/False" && (
              <label>
                Correct answer (kept server-side)
                <select name="correct_answer" defaultValue="True">
                  <option value="True">True</option>
                  <option value="False">False</option>
                </select>
              </label>
            )}

            {createKind === "Coding exercise" && (
              <>
                <label>
                  Language
                  <input name="language" defaultValue="python" />
                </label>
                <label>
                  Starter code
                  <textarea
                    name="starter_code"
                    rows={4}
                    className="font-mono text-sm"
                    placeholder="def solve(nums):\n    pass"
                  />
                </label>
                <label>
                  Examples (Markdown)
                  <textarea name="examples" rows={2} />
                </label>
                <label>
                  Constraints
                  <input name="constraints" placeholder="O(n) time, O(1) space" />
                </label>
              </>
            )}

            {createKind === "Project milestone" && (
              <label>
                Checklist steps (one per line)
                <textarea
                  name="checklist_raw"
                  rows={4}
                  placeholder={"Design database schema\nWrite API endpoints\nAdd pytest tests"}
                />
              </label>
            )}

            <label>
              Explanation (shown after toggle)
              <textarea name="explanation" rows={2} />
            </label>
            {lesson && (
              <label className="row text-sm">
                <input name="scope" type="checkbox" />
                Assign to entire module
              </label>
            )}
            <Button>Save practice item</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
