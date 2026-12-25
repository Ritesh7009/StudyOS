import { useState } from "react";
import { Trash2, Plus, CheckCircle2, XCircle, Code2, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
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
      </div>
      <div className="practice-notice">
        Drafts and snapshots are saved privately in your account — code is not executed here.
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
  const [editing, setEditing] = useState<PracticeItem | null>(null);
  const [filterKind, setFilterKind] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "done">("all");
  const [createKind, setCreateKind] = useState("Coding exercise");
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [savingForm, setSavingForm] = useState(false);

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
              Quizzes are graded automatically; coding exercises store drafts without execution.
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
                <div className="row !gap-0">
                  <Icon
                    title="Edit practice"
                    onClick={() => {
                      setCreateKind(t.kind);
                      setEditing(t);
                    }}
                  >
                    <Pencil />
                  </Icon>
                  <ActionMenu
                    label={"Actions for practice " + t.title}
                    items={[
                      {
                        label: "Edit item",
                        icon: <Pencil />,
                        onSelect: () => {
                          setCreateKind(t.kind);
                          setEditing(t);
                        },
                      },
                      {
                        label: t.done ? "Mark incomplete" : "Mark complete",
                        icon: <CheckCircle2 />,
                        onSelect: () =>
                          save("practice/" + t.id, { done: !t.done }, "PATCH"),
                      },
                      ...(t.kind === "Coding exercise"
                        ? [
                            {
                              label: "Reset draft code",
                              icon: <RotateCcw />,
                              onSelect: async () => {
                                if (
                                  await save(
                                    "practice/" + t.id,
                                    { draft_code: t.starter_code || "" },
                                    "PATCH",
                                  )
                                ) {
                                  toast.success("Draft reset to starter code");
                                }
                              },
                            },
                          ]
                        : []),
                      {
                        label: "Delete practice",
                        icon: <Trash2 />,
                        destructive: true,
                        separatorBefore: true,
                        onSelect: async () => {
                          await remove("practice/" + t.id, t.title, {
                            title: "Delete practice item?",
                            description:
                              "Removes this practice item. Historical attempt logs remain preserved.",
                            confirmLabel: "Delete practice",
                          });
                        },
                      },
                    ]}
                  />
                </div>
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
                    if (submittingId === t.id) return;
                    setSubmittingId(t.id);
                    const ans = values(e.currentTarget).answer;
                    const res = await save<AttemptItem>("attempts", {
                      practice_id: t.id,
                      answer: ans,
                    });
                    setSubmittingId(null);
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
                  <Button variant="secondary" disabled={submittingId === t.id}>
                    {submittingId === t.id ? "Checking…" : "Check answer"}
                  </Button>
                </form>
              ) : (
                <form
                  className="stack"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (submittingId === t.id) return;
                    setSubmittingId(t.id);
                    const f = e.currentTarget;
                    const ok = await save("attempts", {
                      practice_id: t.id,
                      answer: values(f).answer,
                    });
                    setSubmittingId(null);
                    if (ok) f.reset();
                  }}
                >
                  <textarea
                    name="answer"
                    aria-label="Answer"
                    required
                    rows={3}
                    placeholder="Record your answer or reflection…"
                  />
                  <Button variant="secondary" disabled={submittingId === t.id}>
                    {submittingId === t.id ? "Saving…" : "Save attempt"}
                  </Button>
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

      {(add || editing) && (
        <Modal
          title={editing ? "Edit practice item" : "Add practice item"}
          close={() => {
            setAdd(false);
            setEditing(null);
          }}
          wide
          lockClose={savingForm}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (savingForm) return;
              const d = values(e.currentTarget);
              if (!d.title?.trim()) {
                toast.error("Prompt or question cannot be empty.");
                return;
              }
              const options =
                d.kind === "True/False"
                  ? ["True", "False"]
                  : (d.options_raw || "")
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean);
              const existingChecklist = editing?.checklist || [];
              const checklistLines = (d.checklist_raw || "")
                .split("\n")
                .map((s) => s.trim())
                .filter(Boolean);
              const checklist = checklistLines.map((text, idx) => {
                const match = existingChecklist[idx];
                return match && match.text === text
                  ? match
                  : { id: crypto.randomUUID(), text, done: false };
              });
              setSavingForm(true);
              const payload = {
                title: d.title.trim(),
                kind: d.kind,
                topic: d.topic || "",
                explanation: d.explanation || "",
                options,
                ...(editing && !d.correct_answer?.trim()
                  ? {}
                  : { correct_answer: d.correct_answer || "" }),
                language: d.language || "",
                starter_code: d.starter_code || "",
                examples: d.examples || "",
                constraints: d.constraints || "",
                checklist,
                ...(editing
                  ? {}
                  : {
                      module_id: lesson?.module_id || null,
                      lesson_id: lesson ? (d.scope ? null : lesson.id) : null,
                    }),
              };
              const ok = await save(
                editing ? "practice/" + editing.id : "practice",
                payload,
                editing ? "PATCH" : "POST",
              );
              setSavingForm(false);
              if (ok) {
                toast.success(
                  editing ? "Practice item updated" : "Practice item created",
                );
                setAdd(false);
                setEditing(null);
              }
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
                <input
                  name="topic"
                  defaultValue={editing?.topic || ""}
                  placeholder="e.g. AsyncIO, SQL Joins"
                />
              </label>
            </div>
            <label>
              Prompt or question
              <textarea
                name="title"
                rows={2}
                required
                defaultValue={editing?.title || ""}
              />
            </label>

            {createKind === "Multiple choice" && (
              <>
                <label>
                  Options (one per line)
                  <textarea
                    name="options_raw"
                    rows={4}
                    required
                    defaultValue={(editing?.options || []).join("\n")}
                    placeholder={"O(1)\nO(log n)\nO(n)\nO(n log n)"}
                  />
                </label>
                <label>
                  Correct answer (exact match, leave blank to keep existing when editing)
                  <input
                    name="correct_answer"
                    required={!editing}
                    placeholder="O(log n)"
                  />
                </label>
              </>
            )}

            {createKind === "True/False" && (
              <label>
                Correct answer (stored privately in your account)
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
                  <input
                    name="language"
                    defaultValue={editing?.language || "python"}
                  />
                </label>
                <label>
                  Starter code
                  <textarea
                    name="starter_code"
                    rows={4}
                    defaultValue={editing?.starter_code || ""}
                    className="font-mono text-sm"
                    placeholder="def solve(nums):\n    pass"
                  />
                </label>
                <label>
                  Examples (Markdown)
                  <textarea
                    name="examples"
                    rows={2}
                    defaultValue={editing?.examples || ""}
                  />
                </label>
                <label>
                  Constraints
                  <input
                    name="constraints"
                    defaultValue={editing?.constraints || ""}
                    placeholder="O(n) time, O(1) space"
                  />
                </label>
              </>
            )}

            {createKind === "Project milestone" && (
              <label>
                Checklist steps (one per line)
                <textarea
                  name="checklist_raw"
                  rows={4}
                  defaultValue={(editing?.checklist || [])
                    .map((s) => s.text)
                    .join("\n")}
                  placeholder={"Design database schema\nWrite API endpoints\nAdd pytest tests"}
                />
              </label>
            )}

            <label>
              Explanation (shown after toggle)
              <textarea
                name="explanation"
                rows={2}
                defaultValue={editing?.explanation || ""}
              />
            </label>
            {lesson && !editing && (
              <label className="row text-sm">
                <input name="scope" type="checkbox" />
                Assign to entire module
              </label>
            )}
            <Button disabled={savingForm}>
              {savingForm
                ? "Saving…"
                : editing
                  ? "Save changes"
                  : "Save practice item"}
            </Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
