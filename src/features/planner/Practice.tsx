import { shiftCalendarDate, studyToday } from "../../lib/date";
import {
  inferExerciseWeek,
  practiceOrder,
  suggestPracticeSchedule,
} from "../../lib/workload";
import type { Prefs } from "../../lib/preferences";
import { confirmDialog } from "../../stores/confirm";
import { useMemo, useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { useSearchParams } from "react-router-dom";
import {
  Trash2,
  Plus,
  CheckCircle2,
  XCircle,
  Code2,
  Pencil,
  RotateCcw,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Icon, Modal, values } from "../../components/ui/common";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import ActionMenu from "../../components/ui/ActionMenu";
import PracticeSectionNav from "../../components/layout/PracticeSectionNav";
import { validateMcqOptions } from "../../lib/validation";
import { onTabKeyDown } from "../../lib/tabs";
import { qc, save, useData, remove, useAuth } from "../../services/api";
import { Render } from "../notes/Notes";
import {
  CopyConfirmButton,
  SpotlightCard,
} from "../../components/ui/effects";
import { SPRING_SNAPPY } from "../../components/ui/Motion";
import type { AttemptItem, Lesson, PracticeItem, PracticeScheduleBatchResult, Summary } from "../../types";

const WEEKDAY_OPTIONS = [
  [1, "Mon"],
  [2, "Tue"],
  [3, "Wed"],
  [4, "Thu"],
  [5, "Fri"],
  [6, "Sat"],
  [0, "Sun"],
] as const;

const PRACTICE_KINDS = [
  "Coding exercise",
  "Multiple choice",
  "True/False",
  "Short answer",
  "Assignment",
  "Project milestone",
];

function CodingArea({ item }: { item: PracticeItem }) {
  const uid = useAuth((s) => s.user?.id);
  const key = "currio:practice-draft:" + uid + ":" + item.id;
  const original = item.draft_code || item.starter_code || "";
  const [code, setCode] = useState(() => {
    try {
      return localStorage.getItem(key) ?? original;
    } catch {
      return original;
    }
  });
  const [committed, setCommitted] = useState(original);
  const [draftError, setDraftError] = useState(false);
  useEffect(() => {
    setCommitted((prev) => {
      if (prev === original) return prev;
      setCode((cur) => (cur === prev ? original : cur));
      return original;
    });
  }, [original]);
  useEffect(() => {
    if (!uid || uid !== useAuth.getState().user?.id) return;
    try {
      if (code === committed) localStorage.removeItem(key);
      else localStorage.setItem(key, code);
      setDraftError(false);
    } catch {
      setDraftError(true);
    }
  }, [code, committed, key, uid]);
  const [busy, setBusy] = useState(false);

  return (
    <div className="stack">
      <div className="row wrap">
        <small className="font-mono">{item.language || "code"}</small>
        {code !== committed && (
          <small role="status">
            {draftError ? "Unsaved changes" : "Draft on this device"}
          </small>
        )}
      </div>
      <div className="practice-notice">
        Edits stay on this device until you save a draft or submit a snapshot.
        This editor does not run code.
      </div>
      {code === "" && Boolean(item.starter_code) && (
        <small role="status" className="muted">
          An empty editor stays local on this device, but saving an empty draft
          reverts to starter code on reload. Use Reset to restore starter code cleanly.
        </small>
      )}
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
        maxLength={20000}
        className="code-editor"
        rows={8}
        spellCheck={false}
        aria-label={"Code editor for " + item.title}
        value={code}
        onChange={(e) => setCode(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Tab" && !e.shiftKey && e.ctrlKey) {
            e.preventDefault();
            const el = e.currentTarget;
            const start = el.selectionStart;
            const end = el.selectionEnd;
            const next = code.slice(0, start) + "  " + code.slice(end);
            setCode(next);
            requestAnimationFrame(() =>
              el.setSelectionRange(start + 2, start + 2),
            );
          }
        }}
      />
      <div className="row wrap !gap-2">
        <Button
          variant="secondary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            if (
              await save("practice/" + item.id, { draft_code: code }, "PATCH")
            ) {
              setCommitted(code);
              toast.success("Code draft saved");
            }
            setBusy(false);
          }}
        >
          Save draft
        </Button>
        <Button
          disabled={busy || !code.trim()}
          onClick={async () => {
            setBusy(true);
            if (
              await save("practice/" + item.id, { draft_code: code }, "PATCH")
            )
              setCommitted(code);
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
        <CopyConfirmButton
          label="Copy code"
          copiedLabel="Copied"
          onCopy={() => {
            void navigator.clipboard
              .writeText(code)
              .catch(() => toast.error("Could not copy code"));
          }}
        />
        <Button
          type="button"
          variant="ghost"
          disabled={
            busy || (committed === code && code === (item.starter_code || ""))
          }
          onClick={async () => {
            if (
              await confirmDialog({
                title: "Reset draft code?",
                description:
                  "Replace this draft with the starter code on this device and in your account?",
                destructive: true,
                confirmLabel: "Reset draft",
              })
            ) {
              const starter = item.starter_code || "";
              setBusy(true);
              if (
                await save(
                  "practice/" + item.id,
                  { draft_code: starter },
                  "PATCH",
                )
              ) {
                setCommitted(starter);
                setCode(starter);
                toast.success("Draft reset to starter code");
              }
              setBusy(false);
            }
          }}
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
  const courses = useData<Summary[]>(
    "courses?sort=name",
    !lesson && !editing?.lesson_id,
  );
  const [course, setCourse] = useState(editing?.course_id || "");
  const initialKind = editing?.kind || "Coding exercise";
  const initialTopic = editing?.topic || "";
  const initialTitle = editing?.title || "";
  const initialOptionsRaw = (editing?.options || []).join("\n");
  const initialLanguage = editing?.language || "python";
  const initialStarterCode = editing?.starter_code || "";
  const initialExamples = editing?.examples || "";
  const initialConstraints = editing?.constraints || "";
  const initialChecklistRaw = (editing?.checklist || [])
    .map((s) => s.text)
    .join("\n");
  const initialExplanation = editing?.explanation || "";

  const [kind, setKind] = useState(initialKind);
  const [topic, setTopic] = useState(initialTopic);
  const [title, setTitle] = useState(initialTitle);
  const [optionsRaw, setOptionsRaw] = useState(initialOptionsRaw);
  const [correctAnswer, setCorrectAnswer] = useState(
    editing?.correct_answer || (editing?.kind === "True/False" ? "True" : ""),
  );
  const [language, setLanguage] = useState(initialLanguage);
  const [scheduled, schedule] = useState(editing?.scheduled_date || "");
  const [week, changeWeek] = useState(String(editing?.week || ""));
  const [starterCode, setStarterCode] = useState(initialStarterCode);
  const [examples, setExamples] = useState(initialExamples);
  const [constraints, setConstraints] = useState(initialConstraints);
  const [checklistRaw, setChecklistRaw] = useState(initialChecklistRaw);
  const [explanation, setExplanation] = useState(initialExplanation);
  const [assignModule, setAssignModule] = useState(false);
  const [touched, setTouched] = useState<{
    title?: boolean;
    options?: boolean;
    answer?: boolean;
  }>({});
  const [busy, setBusy] = useState(false);

  const isDirty =
    course !== (editing?.course_id || "") ||
    kind !== initialKind ||
    topic !== initialTopic ||
    title !== initialTitle ||
    optionsRaw !== initialOptionsRaw ||
    ((kind === "Multiple choice" || kind === "True/False") &&
      correctAnswer !==
        (editing?.correct_answer ||
          (editing?.kind === "True/False" ? "True" : ""))) ||
    language !== initialLanguage ||
    scheduled !== (editing?.scheduled_date || "") || week !== String(editing?.week || "") ||
    starterCode !== initialStarterCode ||
    examples !== initialExamples ||
    constraints !== initialConstraints ||
    checklistRaw !== initialChecklistRaw ||
    explanation !== initialExplanation ||
    assignModule;

  const titleError = !title.trim() ? "Prompt or question is required." : "";
  const mcqCheck =
    kind === "Multiple choice"
      ? validateMcqOptions(optionsRaw)
      : { options: [] as string[], error: null };
  const hasValidMcqSelection =
    Boolean(correctAnswer) && mcqCheck.options.includes(correctAnswer);
  const mcqAnswerError =
    kind === "Multiple choice" && !mcqCheck.error && !hasValidMcqSelection
      ? "Select the correct answer from the options above."
      : "";

  const isValid = !titleError && !mcqCheck.error && !mcqAnswerError;

  return (
    <Modal
      title={editing ? "Edit practice item" : "Add practice item"}
      close={close}
      wide
      lockClose={busy}
      dirty={isDirty}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched({ title: true, options: true, answer: true });
          if (!isValid) {
            e.currentTarget
              .querySelector<HTMLElement>('[aria-invalid="true"]')
              ?.focus();
            return;
          }
          const options =
            kind === "True/False" ? ["True", "False"] : mcqCheck.options;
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
            ...(!lesson && !editing?.lesson_id
              ? { course_id: course || null }
              : {}),
            explanation: explanation.trim(),
            options,
            ...(kind === "Multiple choice"
              ? correctAnswer
                ? { correct_answer: correctAnswer }
                : {}
              : kind === "True/False"
                ? { correct_answer: correctAnswer || "True" }
                : {}),
            language: language.trim(),
            scheduled_date: scheduled || null, week: week ? Number(week) : null,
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
                const next = e.target.value;
                setKind(next);
                if (next === "True/False") setCorrectAnswer("True");
                else if (next === "Multiple choice")
                  setCorrectAnswer(
                    editing?.correct_answer &&
                      optionsRaw
                        .split("\n")
                        .some((x) => x.trim() === editing.correct_answer)
                      ? editing.correct_answer
                      : "",
                  );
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
        <div className="pair">
          <label>Practice date<input type="date" value={scheduled} onChange={e=>schedule(e.target.value)} /></label>
          <label>Week number<input type="number" min={1} max={999} value={week} onChange={e=>changeWeek(e.target.value)} /></label>
        </div>
        {!lesson && !editing?.lesson_id && (
          <label>
            Course
            <select value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">Independent practice</option>
              {courses.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          <span>
            Prompt or question{" "}
            <span aria-hidden="true" className="danger-text">
              *
            </span>
          </span>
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
            <small role="alert" className="danger-text">
              {titleError}
            </small>
          )}
        </label>

        {kind === "Multiple choice" && (
          <>
            <label>
              <span>
                Options (one distinct option per line){" "}
                <span aria-hidden="true" className="danger-text">
                  *
                </span>
              </span>
              <textarea
                name="options_raw"
                rows={4}
                required
                aria-invalid={Boolean(touched.options && mcqCheck.error)}
                onBlur={() => setTouched((t) => ({ ...t, options: true }))}
                value={optionsRaw}
                onChange={(e) => {
                  const nextRaw = e.target.value;
                  setOptionsRaw(nextRaw);
                  if (correctAnswer) {
                    const nextOpts = nextRaw
                      .split("\n")
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (!nextOpts.includes(correctAnswer)) {
                      setCorrectAnswer("");
                    }
                  }
                }}
                placeholder={"O(1)\nO(log n)\nO(n)\nO(n log n)"}
              />
              {touched.options && mcqCheck.error && (
                <small role="alert" className="danger-text">
                  {mcqCheck.error}
                </small>
              )}
            </label>
            {
              <label>
                <span>
                  Correct answer{" "}
                  <span aria-hidden="true" className="danger-text">
                    *
                  </span>
                </span>
                <select
                  name="correct_answer"
                  required
                  aria-invalid={Boolean(touched.answer && mcqAnswerError)}
                  onBlur={() => setTouched((t) => ({ ...t, answer: true }))}
                  value={hasValidMcqSelection ? correctAnswer : ""}
                  onChange={(e) => setCorrectAnswer(e.target.value)}
                >
                  <option value="">Select the correct answer</option>
                  {mcqCheck.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {mcqAnswerError &&
                  (touched.answer ||
                    touched.options ||
                    Boolean(optionsRaw.trim())) && (
                    <small role="alert" className="danger-text">
                      {mcqAnswerError}
                    </small>
                  )}
              </label>
            }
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
              placeholder={
                "Design database schema\nWrite API endpoints\nAdd pytest tests"
              }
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
          {busy ? "Saving…" : editing ? "Save changes" : "Save practice item"}
        </Button>
      </form>
    </Modal>
  );
}

function ScheduleExistingModal({
  items,
  today,
  defaultWeekdays,
  close,
}: {
  items: PracticeItem[];
  today: string;
  defaultWeekdays: number[];
  close: () => void;
}) {
  const [selected, setSelected] = useState<string[]>(() =>
    items.map((item) => item.id),
  );
  const [startDate, setStartDate] = useState(today);
  const [weekdays, setWeekdays] = useState<number[]>(() =>
    defaultWeekdays.length ? defaultWeekdays : [1, 2, 3, 4, 5],
  );
  const [weekInputs, setWeekInputs] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      items.map((item) => {
        const inferred = inferExerciseWeek(item);
        return [item.id, inferred !== null ? String(inferred) : ""];
      }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState("");

  const selectedItems = useMemo(
    () => items.filter((item) => selected.includes(item.id)),
    [items, selected],
  );

  const weekOverrides = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const item of selectedItems) {
      const raw = (weekInputs[item.id] ?? "").trim();
      if (!raw) {
        out[item.id] = null;
      } else {
        const num = Number(raw);
        out[item.id] =
          Number.isInteger(num) && num >= 1 && num <= 999 ? num : null;
      }
    }
    return out;
  }, [selectedItems, weekInputs]);

  const invalidWeek = selectedItems.some((item) => {
    const raw = (weekInputs[item.id] ?? "").trim();
    if (!raw) return false;
    const num = Number(raw);
    return !Number.isInteger(num) || num < 1 || num > 999;
  });

  const preview = useMemo(() => {
    if (!selectedItems.length || !startDate) return [];
    return suggestPracticeSchedule(selectedItems, {
      startDate,
      weekdays,
      weekOverrides,
    });
  }, [selectedItems, startDate, weekdays, weekOverrides]);

  const previewById = useMemo(
    () => new Map(preview.map((row) => [row.id, row])),
    [preview],
  );

  const toggleDay = (dayNum: number) => {
    setWeekdays((prev) =>
      prev.includes(dayNum)
        ? prev.length > 1
          ? prev.filter((d) => d !== dayNum)
          : prev
        : [...prev, dayNum].sort((a, b) => a - b),
    );
  };

  const toggleItem = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <Modal
      title="Schedule existing exercises"
      close={close}
      wide
      lockClose={busy}
    >
      <div className="stack">
        <p className="text-sm muted">
          Assign suggested practice dates to unscheduled exercises. Each exercise
          is checked and saved individually in a transaction (up to 100 per batch),
          so existing dates, answers, drafts, attempt history, and completion status
          are never overwritten.
        </p>

        <div className="pair">
          <label>
            Start date
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </label>
          <div className="stack !gap-1">
            <span className="text-xs font-medium">Practice days</span>
            <div className="row wrap !gap-1.5" role="group" aria-label="Preferred practice days">
              {WEEKDAY_OPTIONS.map(([dayNum, label]) => (
                <button
                  key={dayNum}
                  type="button"
                  className={
                    "btn text-xs !px-2.5 !py-1 " +
                    (weekdays.includes(dayNum) ? "primary" : "secondary")
                  }
                  aria-pressed={weekdays.includes(dayNum)}
                  onClick={() => toggleDay(dayNum)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="row wrap !gap-2">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSelected(items.map((i) => i.id))}
          >
            Select all
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setSelected([])}
          >
            Clear selection
          </Button>
          <small className="muted tabular">
            {selectedItems.length} of {items.length} selected
          </small>
        </div>

        <div className="overflow-x-auto max-h-[300px] overflow-y-auto border border-[var(--line)] rounded-[var(--radius-sm)]">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b border-[var(--line)]">
                <th className="p-2 w-8">
                  <span className="sr-only">Include</span>
                </th>
                <th className="p-2">Exercise</th>
                <th className="p-2 w-24">Week</th>
                <th className="p-2 w-32">Suggested date</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const checked = selected.includes(item.id);
                const plan = previewById.get(item.id);
                const inferred = inferExerciseWeek(item);
                return (
                  <tr
                    key={item.id}
                    className="border-b border-[var(--line)] last:border-b-0"
                  >
                    <td className="p-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        aria-label={`Select ${item.title}`}
                        onChange={() => toggleItem(item.id)}
                      />
                    </td>
                    <td className="p-2">
                      <div className="font-medium">{item.title}</div>
                      {item.week == null && inferred !== null && (
                        <small className="muted">
                          Detected from title: Week {inferred}
                        </small>
                      )}
                    </td>
                    <td className="p-2">
                      <input
                        type="number"
                        min={1}
                        max={999}
                        aria-label={`Week number for ${item.title}`}
                        placeholder="—"
                        value={weekInputs[item.id] ?? ""}
                        onChange={(e) =>
                          setWeekInputs((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                      />
                    </td>
                    <td className="p-2 tabular">
                      {checked && plan ? plan.date : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {invalidWeek && (
          <small role="alert" className="danger-text">
            Week numbers must be whole numbers between 1 and 999 (or blank).
          </small>
        )}

        <div className="row justify-end !gap-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={busy || !preview.length || !startDate || invalidWeek}
            onClick={async () => {
              if (busy || !preview.length || !startDate || invalidWeek) return;
              setBusy(true);
              const byId = new Map(items.map((item) => [item.id, item]));
              const batchItems = preview
                .map((row) => {
                  const orig = byId.get(row.id);
                  if (!orig || orig.scheduled_date || orig.done) return null;
                  const entry: {
                    id: string;
                    scheduled_date: string;
                    expected_week: number | null;
                    week?: number | null;
                  } = {
                    id: row.id,
                    scheduled_date: row.date,
                    expected_week: orig.week ?? null,
                  };
                  if ((orig.week ?? null) !== (row.week ?? null)) {
                    entry.week = row.week ?? null;
                  }
                  return entry;
                })
                .filter((x): x is NonNullable<typeof x> => Boolean(x));
              if (!batchItems.length) {
                setBusy(false);
                toast.info("All selected exercises are already scheduled or completed.");
                close();
                return;
              }
              const CHUNK_SIZE = 100;
              const chunks: (typeof batchItems)[] = [];
              for (let i = 0; i < batchItems.length; i += CHUNK_SIZE) {
                chunks.push(batchItems.slice(i, i + CHUNK_SIZE));
              }
              const scheduledIds: string[] = [];
              const skippedEntries: PracticeScheduleBatchResult["skipped"] = [];
              const failedEntries: PracticeScheduleBatchResult["failed"] = [];
              let requestError = false;

              for (let i = 0; i < chunks.length; i++) {
                setProgressText(
                  chunks.length > 1
                    ? `Scheduling batch ${i + 1} of ${chunks.length}…`
                    : "Scheduling…",
                );
                const res = await save<PracticeScheduleBatchResult>(
                  "practice/schedule-batch",
                  { items: chunks[i] },
                  "POST",
                  false,
                );
                if (!res) {
                  requestError = true;
                  for (const item of chunks[i]) {
                    failedEntries.push({ id: item.id, reason: "Request failed." });
                  }
                  continue;
                }
                scheduledIds.push(...res.scheduled);
                skippedEntries.push(...res.skipped);
                failedEntries.push(...res.failed);
              }
              await qc.invalidateQueries({
                predicate: (q) =>
                  ["practice", "analytics", "search"].includes(
                    String(q.queryKey[0]).split(/[/?]/)[0],
                  ),
              });
              setBusy(false);
              setProgressText("");
              if (requestError && !scheduledIds.length && !skippedEntries.length) {
                toast.error("Could not schedule exercises. Please retry.");
                return;
              }
              const scheduledCount = scheduledIds.length;
              const skippedCount = skippedEntries.length;
              const failedCount = failedEntries.length;
              const summary = [
                scheduledCount ? `${scheduledCount} scheduled` : "",
                skippedCount ? `${skippedCount} skipped` : "",
                failedCount ? `${failedCount} failed` : "",
              ]
                .filter(Boolean)
                .join(" · ");
              if (failedCount > 0) {
                setSelected(failedEntries.map((f) => f.id));
                toast.warning(summary || "Some exercises could not be scheduled.");
              } else if (skippedCount > 0) {
                toast.info(summary || "Some exercises were already updated elsewhere.");
                close();
              } else {
                toast.success(
                  `Scheduled ${scheduledCount} exercise${scheduledCount === 1 ? "" : "s"}.`,
                );
                close();
              }
            }}
          >
            {busy ? progressText || "Scheduling…" : `Apply schedule (${preview.length})`}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

const PRACTICE_TABS = [
  "all",
  "coding",
  "quizzes",
  "assignments",
  "milestones",
] as const;
type PracticeTab = (typeof PRACTICE_TABS)[number];

export default function Practice({ lesson }: { lesson?: Lesson }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [add, setAdd] = useState(false);
  const [schedulingExisting, setSchedulingExisting] = useState(false);
  const [editing, setEditing] = useState<PracticeItem | null>(null);
  const [tab, setTab] = useState<PracticeTab>("all");
  const [search, setSearch] = useState("");
  const [topicFilter, setTopicFilter] = useState("");
  const today = studyToday();
  const weekEnd = shiftCalendarDate(today, 6);
  const [statusFilter, setStatusFilter] = useState<string>(
    "all",
  );
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [missingItemNotice, setMissingItemNotice] = useState<string | null>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});

  const { data, error } = useData<PracticeItem[]>("practice");
  const attempts = useData<AttemptItem[]>("attempts");
  const prefs = useData<Prefs>("users/me/preferences", !lesson);
  const requestedItem = !lesson ? searchParams.get("item") || "" : "";

  useEffect(() => {
    if (lesson || !data || !requestedItem) return;
    const found = data.find((t) => t.id === requestedItem);
    if (found) {
      setTab("all");
      setSearch("");
      setTopicFilter("");
      setStatusFilter("all");
      setFocusedItemId(found.id);
      setMissingItemNotice(null);
    } else {
      setFocusedItemId(null);
      setMissingItemNotice("The linked practice item could not be found or was deleted.");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("item");
    setSearchParams(next, { replace: true });
  }, [lesson, data, requestedItem, searchParams, setSearchParams]);

  useEffect(() => {
    if (!focusedItemId) return;
    const el = itemRefs.current[focusedItemId];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  }, [focusedItemId, data]);

  const q = search.trim().toLowerCase();

  const items = data?.filter((t) => {
    if (lesson) {
      return (
        t.lesson_id === lesson.id ||
        (!t.lesson_id && t.module_id === lesson.module_id)
      );
    }
    if (topicFilter && t.topic !== topicFilter) return false;
    if (tab === "coding" && t.kind !== "Coding exercise") return false;
    if (
      tab === "quizzes" &&
      !["Multiple choice", "True/False", "Short answer"].includes(t.kind)
    )
      return false;
    if (tab === "assignments" && t.kind !== "Assignment") return false;
    if (tab === "milestones" && t.kind !== "Project milestone") return false;
    if (statusFilter === "today" && (t.done || t.scheduled_date !== today)) return false;
    if (statusFilter === "this_week" && (t.done || !t.scheduled_date || t.scheduled_date < today || t.scheduled_date > weekEnd)) return false;
    if (statusFilter === "overdue" && (t.done || !t.scheduled_date || t.scheduled_date >= today)) return false;
    if (statusFilter === "upcoming" && (t.done || !t.scheduled_date || t.scheduled_date <= today)) return false;
    if (statusFilter === "unscheduled" && (t.done || Boolean(t.scheduled_date))) return false;
    if (statusFilter === "open" && t.done) return false;
    if (statusFilter === "done" && !t.done) return false;
    if (q && !`${t.title} ${t.topic || ""} ${t.kind}`.toLowerCase().includes(q))
      return false;
    return true;
  }).sort(practiceOrder);

  const openCount = data?.filter((t) => !t.done).length || 0;
  const doneCount = data?.filter((t) => t.done).length || 0;
  const unscheduledItems = data?.filter((t) => !t.done && !t.scheduled_date) || [];

  return (
    <div className="stack">
      <div className="row wrap">
        {lesson ? (
          <h3 className="grow">Practice</h3>
        ) : (
          <div className="grow">
            <h1>Practice</h1>
            <p className="text-sm tabular">
              {openCount} open · {doneCount} completed
            </p>
          </div>
        )}
        {!lesson && unscheduledItems.length > 0 && (
          <Button
            variant="secondary"
            onClick={() => setSchedulingExisting(true)}
          >
            <CalendarClock />
            Schedule existing exercises
          </Button>
        )}
        <Button onClick={() => setAdd(true)}>
          <Plus />
          Add practice
        </Button>
      </div>

      {!lesson && <PracticeSectionNav />}

      {!lesson && !!data?.length && <div className="study-summary" role="group" aria-label="Practice schedule">
        {([
          ["today","Today",data.filter(p=>!p.done && p.scheduled_date===today).length],
          ["overdue","Overdue",data.filter(p=>!p.done && p.scheduled_date && p.scheduled_date<today).length],
          ["upcoming","Upcoming",data.filter(p=>!p.done && p.scheduled_date && p.scheduled_date>today).length],
          ["unscheduled","Unscheduled",unscheduledItems.length],
          ["done","Completed",doneCount],
        ] as const).map(([id,label,n])=>
          <button key={id} aria-pressed={statusFilter===id} onClick={()=>{
            setStatusFilter(statusFilter===id?"all":id);
            setTab("all"); setTopicFilter(""); setSearch("");
          }}>{label}<strong>{n}</strong></button>)}
      </div>}
      {!lesson && missingItemNotice && (
        <div className="card row wrap !gap-2" role="status">
          <span className="grow text-sm">{missingItemNotice}</span>
          <Button variant="ghost" onClick={() => setMissingItemNotice(null)}>
            Dismiss
          </Button>
        </div>
      )}

      {!lesson && (
        <div className="row wrap">
          <div
            className="currio-seg"
            role="tablist"
            aria-label="Practice categories"
            onKeyDown={(e) => onTabKeyDown(e, PRACTICE_TABS, tab, setTab)}
          >
            {(
              [
                ["all", "All"],
                ["coding", "Coding"],
                ["quizzes", "Quizzes"],
                ["assignments", "Assignments"],
                ["milestones", "Milestones"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                type="button"
                className="currio-seg-btn"
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onClick={() => setTab(id)}
              >
                {tab === id && (
                  <motion.span
                    layoutId="practice-tab-pill"
                    className="currio-seg-thumb"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                  />
                )}
                <span className="currio-seg-label">{label}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            className="!w-auto min-w-[180px]"
            aria-label="Search practice items"
            placeholder="Search prompts or topics…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="!w-auto max-w-full"
            aria-label="Filter by topic"
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
          >
            <option value="">All topics</option>
            {[...new Set(data?.map((t) => t.topic).filter(Boolean))]
              .sort()
              .map((t) => (
                <option key={t}>{t}</option>
              ))}
          </select>
          <select
            className="!w-auto"
            aria-label="Filter practice status"
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value)
            }
          >
            <option value="all">All statuses</option>
            <option value="today">Today</option>
            <option value="this_week">Next 7 days</option>
            <option value="overdue">Overdue</option>
            <option value="upcoming">Upcoming</option>
            <option value="unscheduled">Unscheduled</option>
            <option value="open">Incomplete</option>
            <option value="done">Completed</option>
          </select>
        </div>
      )}

      {!items ? (
        <ListPageSkeleton kind="practice" section error={error} />
      ) : !items.length ? (
        <div className="card stack">
          <div className="row">
            <Code2 className="w-4 h-4" />
            <h3>
              {data?.length
                ? "No matching practice items"
                : "No practice items yet"}
            </h3>
          </div>
          <p className="text-sm">
            {data?.length ? "Try another topic, status or exercise type." : "Create quizzes, short-answer drills, coding exercises, or project checklists."}
          </p>
          {!data?.length && <Button className="w-fit" variant="secondary" onClick={()=>setAdd(true)}>Create an exercise</Button>}
        </div>
      ) : (
        items.map((t) => {
          const history =
            attempts.data?.filter((a) => a.practice_id === t.id) || [];
          const objective =
            t.kind === "Multiple choice" || t.kind === "True/False";
          const choices =
            t.kind === "True/False" ? ["True", "False"] : t.options || [];

          const isFocused = focusedItemId === t.id;
          return (
            <div
              key={t.id}
              ref={(node) => {
                itemRefs.current[t.id] = node;
              }}
              tabIndex={-1}
              data-focused-item={isFocused ? "true" : undefined}
              className={
                "rounded-[var(--radius-card)] outline-none" +
                (isFocused
                  ? " ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-[var(--bg)]"
                  : "")
              }
            >
            <SpotlightCard className="card stack">
              <div className="row wrap">
                <label className="row grow min-w-0">
                  <input
                    type="checkbox"
                    checked={t.done}
                    onChange={() =>
                      save("practice/" + t.id, { done: !t.done }, "PATCH")
                    }
                  />
                  <span
                    className={"font-medium " + (t.done ? "line-through" : "")}
                  >
                    {t.title}
                  </span>
                </label>
                <small>{[
                  t.kind,
                  t.topic,
                  t.week
                    ? "Week " + t.week
                    : !t.scheduled_date && inferExerciseWeek(t) !== null
                      ? `Detected: Week ${inferExerciseWeek(t)}`
                      : "",
                  t.scheduled_date,
                ].filter(Boolean).join(" · ")}</small>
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
                      {
                        label: "Delete practice",
                        icon: <Trash2 />,
                        destructive: true,
                        separatorBefore: true,
                        onSelect: async () => {
                          const uid = useAuth.getState().user?.id;
                          if (
                            await remove("practice/" + t.id, t.title, {
                              title: "Delete practice item?",
                              description:
                                "Removes this practice item. Historical attempt logs remain preserved.",
                              confirmLabel: "Delete practice",
                            })
                          ) {
                            try {
                              localStorage.removeItem(
                                "currio:practice-draft:" + uid + ":" + t.id,
                              );
                            } catch {
                              toast.warning(
                                "Check browser storage for a remaining draft.",
                              );
                            }
                          }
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
                      if (res.correct === true)
                        toast.success(res.feedback || "Correct");
                      else if (res.correct === false)
                        toast.error(res.feedback || "Incorrect");
                      else toast.info(res.feedback || "Answer recorded");
                    }
                  }}
                >
                  <div className="stack">
                    {choices.map((opt) => (
                      <label className="row line text-sm" key={opt}>
                        <input
                          type="radio"
                          name="answer"
                          value={opt}
                          required
                        />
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
                    {history.map((a) => (
                      <div className="line row wrap text-xs" key={a.id}>
                        {a.correct === true ? (
                          <CheckCircle2 className="w-3.5 h-3.5 green shrink-0" />
                        ) : a.correct === false ? (
                          <XCircle className="w-3.5 h-3.5 shrink-0" />
                        ) : null}
                        <span className="grow truncate font-mono">
                          {a.answer}
                        </span>
                        <small>
                          {a.feedback ||
                            new Date(a.created_at).toLocaleString()}
                        </small>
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
            </SpotlightCard>
            </div>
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
      {schedulingExisting && unscheduledItems.length > 0 && (
        <ScheduleExistingModal
          items={unscheduledItems}
          today={today}
          defaultWeekdays={prefs.data?.days || [1, 2, 3, 4, 5]}
          close={() => setSchedulingExisting(false)}
        />
      )}
    </div>
  );
}
