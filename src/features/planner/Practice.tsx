import { useState } from "react";
import { Trash2, Plus, CheckCircle2, XCircle, Code2, Pencil, RotateCcw, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { validateMcqOptions } from "../../lib/validation";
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
        <Button
          type="button"
          variant="ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              toast.success("Code copied");
            } catch {
              toast.error("Could not copy code");
            }
          }}
        >
          <Copy />
          Copy
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy || code === (item.starter_code || "")}
          onClick={() => setCode(item.starter_code || "")}
        >
          <RotateCcw />
          Reset
        </Button>
      </div>
    </div>
  );
}

function PracticeModal({
  editing,
  lesson,
  close,
}: {
  editing: PracticeItem | null;
  lesson?: Lesson;
  close: () => void;
}) {
  const [kind, setKind] = useState(editing?.kind || "Coding exercise");
  const [topic, setTopic] = useState(editing?.topic || "");
  const [title, setTitle] = useState(editing?.title || "");
  const [optionsRaw, setOptionsRaw] = useState((editing?.options || []).join("\n"));
  const [correctAnswer, setCorrectAnswer] = useState(
    editing?.kind === "True/False" ? "True" : "",
  );
  const [language, setLanguage] = useState(editing?.language || "python");
  const [starterCode, setStarterCode] = useState(editing?.starter_code || "");
  const [examples, setExamples] = useState(editing?.examples || "");
  const [constraints, setConstraints] = useState(editing?.constraints || "");
  const [checklistRaw, setChecklistRaw] = useState(
    (editing?.checklist || []).map((s) => s.text).join("\n"),
  );
  const [explanation, setExplanation] = useState(editing?.explanation || "");
  const [assignModule, setAssignModule] = useState(false);
  const [touched, setTouched] = useState<{ title?: boolean; options?: boolean }>({});
  const [busy, setBusy] = useState(false);

  const titleError = !title.trim() ? "Prompt or question is required." : "";
  const mcqCheck =
    kind === "Multiple choice"
      ? validateMcqOptions(optionsRaw)
      : { options: [] as string[], error: null };
  const effectiveCorrect =
    kind === "Multiple choice"
      ? mcqCheck.options.includes(correctAnswer)
        ? correctAnswer
        : mcqCheck.options[0] || ""
      : correctAnswer;
  const optionsChanged =
    Boolean(editing) &&
    kind === "Multiple choice" &&
    optionsRaw.trim() !== (editing?.options || []).join("\n").trim();
  const mcqAnswerError =
    kind === "Multiple choice" &&
    !mcqCheck.error &&
    (!editing || optionsChanged) &&
    !mcqCheck.options.includes(effectiveCorrect)
      ? "Select a valid correct answer from the options above."
      : "";

  const isValid =
    !titleError &&
    !mcqCheck.error &&
    !mcqAnswerError;

  return (
    <Modal
      title={editing ? "Edit practice item" : "Add practice item"}
      close={close}
      wide
      lockClose={busy}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched({ title: true, options: true });
          if (!isValid) {
            e.currentTarget
              .querySelector<HTMLElement>('[aria-invalid="true"]')
              ?.focus();
            return;
          }
          const options = kind === "True/False" ? ["True", "False"] : mcqCheck.options;
          const existingChecklist = editing?.checklist || [];
          const checklistLines = checklistRaw
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean);
          const checklist = checklistLines.map((text, idx) => {
            const match = existingChecklist[idx];
            return match && match.text === text
              ? match
              : { id: crypto.randomUUID(), text, done: false };
          });
          setBusy(true);
          const payload = {
            title: title.trim(),
            kind,
            topic: topic.trim(),
            explanation: explanation.trim(),
            options,
            ...(kind === "Multiple choice"
              ? !editing || optionsChanged || Boolean(correctAnswer)
                ? { correct_answer: effectiveCorrect }
                : {}
              : kind === "True/False"
                ? { correct_answer: correctAnswer || "True" }
                : {}),
            language: language.trim(),
            starter_code: starterCode,
            examples: examples.trim(),
            constraints: constraints.trim(),
            checklist,
            ...(editing
              ? {}
              : {
                  module_id: lesson?.module_id || null,
                  lesson_id: lesson ? (assignModule ? null : lesson.id) : null,
                }),
          };
          const ok = await save(
            editing ? "practice/" + editing.id : "practice",
            payload,
            editing ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) {
            toast.success(
              editing ? "Practice item updated" : "Practice item created",
            );
            close();
          }
        }}
      >
        <div className="pair">
          <label>
            Type
            <select
              name="kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value);
                if (e.target.value === "True/False") setCorrectAnswer("True");
              }}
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
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. AsyncIO, SQL Joins"
            />
          </label>
        </div>
        <label>
          <span>Prompt or question <span aria-hidden="true" className="danger-text">*</span></span>
          <textarea
            name="title"
            rows={2}
            required
            aria-invalid={Boolean(touched.title && titleError)}
            onBlur={() => setTouched((t) => ({ ...t, title: true }))}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          {touched.title && titleError && (
            <small role="alert" className="danger-text">{titleError}</small>
          )}
        </label>

        {kind === "Multiple choice" && (
          <>
            <label>
              <span>Options (one distinct option per line) <span aria-hidden="true" className="danger-text">*</span></span>
              <textarea
                name="options_raw"
                rows={4}
                required
                aria-invalid={Boolean(touched.options && mcqCheck.error)}
                onBlur={() => setTouched((t) => ({ ...t, options: true }))}
                value={optionsRaw}
                onChange={(e) => setOptionsRaw(e.target.value)}
                placeholder={"O(1)\nO(log n)\nO(n)\nO(n log n)"}
              />
              {touched.options && mcqCheck.error && (
                <small role="alert" className="danger-text">{mcqCheck.error}</small>
              )}
            </label>
            {mcqCheck.options.length >= 2 && (
              <label>
                Correct option {editing && !optionsChanged ? "(leave as-is or update)" : ""}
                <select
                  name="correct_answer"
                  value={editing && !optionsChanged && !correctAnswer ? "__keep__" : effectiveCorrect}
                  onChange={(e) =>
                    setCorrectAnswer(e.target.value === "__keep__" ? "" : e.target.value)
                  }
                >
                  {editing && !optionsChanged && (
                    <option value="__keep__">Keep existing saved answer</option>
                  )}
                  {mcqCheck.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {mcqAnswerError && (
                  <small role="alert" className="danger-text">{mcqAnswerError}</small>
                )}
              </label>
            )}
          </>
        )}

        {kind === "True/False" && (
          <label>
            Correct answer (stored privately in your account)
            <select
              name="correct_answer"
              value={correctAnswer || "True"}
              onChange={(e) => setCorrectAnswer(e.target.value)}
            >
              <option value="True">True</option>
              <option value="False">False</option>
            </select>
          </label>
        )}

        {kind === "Coding exercise" && (
          <>
            <label>
              Language
              <input
                name="language"
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
              />
            </label>
            <label>
              Starter code
              <textarea
                name="starter_code"
                rows={4}
                value={starterCode}
                onChange={(e) => setStarterCode(e.target.value)}
                className="font-mono text-sm"
                placeholder={"def solve(nums):\n    pass"}
              />
            </label>
            <label>
              Examples (Markdown)
              <textarea
                name="examples"
                rows={2}
                value={examples}
                onChange={(e) => setExamples(e.target.value)}
              />
            </label>
            <label>
              Constraints
              <input
                name="constraints"
                value={constraints}
                onChange={(e) => setConstraints(e.target.value)}
                placeholder="O(n) time, O(1) space"
              />
            </label>
          </>
        )}

        {kind === "Project milestone" && (
          <label>
            Checklist steps (one per line)
            <textarea
              name="checklist_raw"
              rows={4}
              value={checklistRaw}
              onChange={(e) => setChecklistRaw(e.target.value)}
              placeholder={"Design database schema\nWrite API endpoints\nAdd pytest tests"}
            />
          </label>
        )}

        <label>
          Explanation (shown after toggle)
          <textarea
            name="explanation"
            rows={2}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
          />
        </label>
        {lesson && !editing && (
          <label className="row text-sm">
            <input
              name="scope"
              type="checkbox"
              checked={assignModule}
              onChange={(e) => setAssignModule(e.target.checked)}
            />
            Assign to entire module
          </label>
        )}
        <Button disabled={busy || !isValid}>
          {busy
            ? "Saving…"
            : editing
              ? "Save changes"
              : "Save practice item"}
        </Button>
      </form>
    </Modal>
  );
}

export default function Practice({ lesson }: { lesson?: Lesson }) {
  const [add, setAdd] = useState(false);
  const [editing, setEditing] = useState<PracticeItem | null>(null);
  const [filterKind, setFilterKind] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "done">("all");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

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
        <PracticeModal
          editing={editing}
          lesson={lesson}
          close={() => {
            setAdd(false);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}
