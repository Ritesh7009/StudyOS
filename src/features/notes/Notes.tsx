import { studyToday, shiftCalendarDate } from "../../lib/date";
import { NotesSkeleton } from "../../components/ui/Skeletons";
import { onTabKeyDown } from "../../lib/tabs";
import {
  hasOfflineNote,
  removeOfflineNote,
  writeOfflineNote,
} from "../../lib/storage";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeHighlight from "rehype-highlight";
import {
  Pin,
  Trash2,
  Download,
  Clock3,
  Plus,
  Pencil,
  WifiOff,
  Layers,
  Copy,
  RefreshCw,
  Bold,
  Italic,
  Heading2,
  List,
  CheckSquare,
  Code,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  download,
  qc,
  remove,
  save,
  useAuth,
  useData,
} from "../../services/api";
import { Icon, Modal, time, values } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { Button } from "../../components/ui/button";
import { confirmDialog } from "../../stores/confirm";
import { safeHref, type Deck, type Note, type Summary } from "../../types";
import useDebounce from "../../hooks/useDebounce";
import { motion } from "motion/react";
import { CopyConfirmButton } from "../../components/ui/effects";
import { SPRING_SNAPPY } from "../../components/ui/Motion";

type Props = {
  lesson?: string;
  position?: () => number;
  seek?: (t: number) => void;
};

const mdSchema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
  },
  attributes: {
    ...defaultSchema.attributes,
    code: [["className", /^language-[\w-]+$/]],
    input: ["type", "checked", "disabled"],
  },
};

function CodeBlock({ children }: { children: React.ReactNode }) {
  const preRef = useRef<HTMLPreElement>(null);
  return (
    <div className="code-block">
      <CopyConfirmButton
        className="btn secondary"
        label="Copy"
        copiedLabel="Copied"
        onCopy={() => {
          const text = preRef.current?.querySelector("code")?.textContent;
          if (!text) return;
          void navigator.clipboard.writeText(text).catch(() => {
            toast.error("Could not copy code");
          });
        }}
      />
      <pre ref={preRef}>{children}</pre>
    </div>
  );
}

export function Render({
  body,
  seek,
}: {
  body: string;
  seek?: (t: number) => void;
}) {
  return (
    <div className="markdown">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSanitize, mdSchema], rehypeHighlight]}
        components={{
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          a: ({ href, children }) => {
            if (seek && href?.match(/^#t=\d+$/)) {
              return (
                <button
                  type="button"
                  className="link"
                  onClick={() => seek(Number(href.slice(3)))}
                >
                  {children}
                </button>
              );
            }
            const safe = safeHref(href);
            if (!safe) return <span>{children}</span>;
            return (
              <a
                className="link"
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
              >
                {children}
              </a>
            );
          },
        }}
      >
        {body}
      </Markdown>
    </div>
  );
}

type SelectionAction = {kind:"Practice"|"Revision"; text:string};

function SelectionTask({selection, lesson, course, close}: {
  selection: SelectionAction; lesson?:string | null; course?:string; close:()=>void;
}) {
  const practice = selection.kind === "Practice";
  const [text, edit] = useState(selection.text);
  const [busy, wait] = useState(false);
  const limit = practice ? 2000 : 240;
  return <Modal title={practice ? "Create a practice prompt" : "Schedule revision"} close={close} lockClose={busy}>
    <form className="stack" onSubmit={async e=>{
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const date = String(form.get("date"));
      const base = {title:text.trim(),lesson_id:lesson || null,course_id:course || null};
      wait(true);
      const result = practice
        ? await save("practice",{...base,kind:"Short answer",topic:form.get("topic"),scheduled_date:date})
        : await save("tasks",{...base,kind:"Revision",date,minutes:Number(form.get("minutes"))});
      wait(false);
      if (result) {
        toast.success(practice ? "Practice prompt saved" : "Revision added to Planner");
        close();
      }
    }}>
      <label>{practice ? "Question" : "Revision task"}
        <textarea rows={5} required value={text} onChange={e=>edit(e.target.value)} />
      </label>
      {text.length > limit && <p role="alert">Shorten the selection to {limit} characters before saving.</p>}
      {practice ? <label>Topic<input name="topic" maxLength={80} /></label> :
        <label>Study minutes<input type="number" name="minutes" required min={1} max={1440} defaultValue={15} /></label>}
      <label>Study date<input type="date" name="date" min={studyToday()} required defaultValue={shiftCalendarDate(studyToday(),1)} /></label>
      {!practice && <small>This creates a dated Planner task without a notification.</small>}
      <Button disabled={busy || !text.trim() || text.length>limit}>{busy ? "Saving…" : practice ? "Save practice prompt" : "Add to Planner"}</Button>
    </form>
  </Modal>;
}

export function Editor({
  note,
  lesson,
  position,
  close,
  summary,
}: { summary?: boolean; note?: Note; close: () => void } & Props) {
  const uid = useAuth((s) => s.user?.id || "anon");
  const draftKey = `currio:note-draft:${uid}:${note?.id || (summary ? `summary:${lesson || "none"}` : lesson || "new")}`;
  const normalize = (t: string, b: string, tg: string) =>
    JSON.stringify([t.trim(), b, tg.trim()]);

  const initialTitle = note?.title || (summary ? "Personal summary" : "");
  const initialBody = note?.body || "";
  const initialTags = note?.tags || "";

  const [action, setAction] = useState<SelectionAction>();
  const [selectionCard, makeCard] = useState<Note>();
  const [localFailure, setLocalFailure] = useState(false);
  const [title, setTitle] = useState(initialTitle),
    [body, setBody] = useState(initialBody),
    [tags, setTags] = useState(initialTags),
    [status, setStatus] = useState(note ? "Saved" : "Untouched"),
    [saveFailed, setSaveFailed] = useState(false),
    [mode, setMode] = useState<"split" | "edit" | "preview">("split"),
    [hasDraftNotice, setHasDraftNotice] = useState(false),
    [slashIdx, setSlashIdx] = useState(0),
    [slashOpen, setSlashOpen] = useState(false),
    [slashQuery, setSlashQuery] = useState(""),
    [hasSelection, setHasSelection] = useState(false);

  const area = useRef<HTMLTextAreaElement>(null),
    stored = useRef(note),
    queue = useRef(Promise.resolve(true)),
    saveSeq = useRef(0),
    pendingWrites = useRef(0),
    mounted = useRef(true),
    last = useRef(normalize(initialTitle, initialBody, initialTags)),
    latest = useRef(normalize(initialTitle, initialBody, initialTags));
  latest.current = normalize(title, body, tags);

  // Restore user-scoped local draft if newer/present on mount
  useEffect(() => {
    mounted.current = true;
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          title?: string;
          body?: string;
          tags?: string;
        };
        const snap = normalize(
          parsed.title || "",
          parsed.body || "",
          parsed.tags || "",
        );
        if (
          snap !== last.current &&
          (parsed.title?.trim() || parsed.body?.trim())
        ) {
          setTitle(parsed.title ?? initialTitle);
          setBody(parsed.body ?? initialBody);
          setTags(parsed.tags ?? initialTags);
          setHasDraftNotice(true);
          setStatus("Offline draft");
        }
      }
    } catch {
      // ignore invalid local drafts
    }
    return () => {
      mounted.current = false;
    };
  }, [draftKey]);

  const isDirty = latest.current !== last.current;
  const isBlankNew =
    !stored.current && !title.trim() && !body.trim() && !tags.trim();

  function clearDraft() {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      // ignore storage errors
    }
  }

  function saveDraftLocal(t: string, b: string, tg: string) {
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ title: t, body: b, tags: tg, at: Date.now() }),
      );
      setLocalFailure(false);
    } catch {
      setLocalFailure(true);
    }
  }

  function persist(explicit = false) {
    const content = normalize(title, body, tags);
    // Never create an empty Firestore note
    if (!stored.current && !title.trim() && !body.trim()) {
      clearDraft();
      setSaveFailed(false);
      setStatus("Untouched");
      return Promise.resolve(true);
    }
    if (!pendingWrites.current && content === last.current && stored.current) {
      clearDraft();
      setSaveFailed(false);
      setStatus("Saved");
      return Promise.resolve(true);
    }
    if (!title.trim()) {
      saveDraftLocal(title, body, tags);
      setStatus("Unsaved — enter a title to save");
      return Promise.resolve(false);
    }
    if (!navigator.onLine) {
      saveDraftLocal(title, body, tags);
      setSaveFailed(true);
      setStatus("Offline draft");
      return Promise.resolve(false);
    }

    const seq = ++saveSeq.current;
    const snapTitle = title.trim();
    const snapBody = body;
    const snapTags = tags.trim();

    pendingWrites.current++;
    queue.current = queue.current.then(async () => {
      if (useAuth.getState().user?.id !== uid) return false;
      if (seq < saveSeq.current && latest.current !== content && !explicit) {
        return true;
      }
      if (content === last.current && stored.current) {
        if (latest.current !== content) return false;
        clearDraft();
        if (mounted.current) setStatus("Saved");
        return true;
      }
      const current = stored.current;
      if (mounted.current) {
        setSaveFailed(false);
        setStatus("Saving…");
      }
      try {
        const out = await api<Note>(
          current ? "notes/" + current.id : "notes",
          current ? "PATCH" : "POST",
          {
            title: snapTitle,
            body: snapBody,
            tags: snapTags,
            lesson_id: current?.lesson_id || lesson || null,
            modified: current?.updated_at,
          },
        );
        stored.current = out;
        last.current = content;
        if (latest.current === content) {
          clearDraft();
          setHasDraftNotice(false);
        }
        if (mounted.current) {
          setSaveFailed(false);
          setStatus(latest.current === content ? "Saved" : "Unsaved changes");
        }
        const activeUid = useAuth.getState().user?.id;
        if (activeUid === uid && hasOfflineNote(activeUid, out.id)) cache(out);
        void qc.invalidateQueries({
          predicate: (q) => String(q.queryKey[0]).startsWith("notes"),
        });
        // An older successful write cannot close the editor over newer typing.
        return latest.current === content;
      } catch (e) {
        const msg = (e as Error).message || "Could not save note";
        if (latest.current === content)
          saveDraftLocal(snapTitle, snapBody, snapTags);
        if (mounted.current) {
          if (latest.current !== content) return false;
          setSaveFailed(true);
          if (/conflict|modified/i.test(msg)) setStatus("Conflict detected");
          else if (!navigator.onLine || /offline|network/i.test(msg))
            setStatus("Offline draft");
          else setStatus("Save failed");
        }
        return false;
      }
    }).finally(()=>{ pendingWrites.current--; });
    return queue.current;
  }

  useEffect(() => {
    const content = normalize(title, body, tags);
    const dirty = pendingWrites.current > 0 || last.current !== content;
    if (dirty) {
      saveDraftLocal(title, body, tags);
      if (title.trim() && status !== "Saving…") {
        setStatus(navigator.onLine ? "Unsaved changes" : "Offline draft");
      } else if (!title.trim() && (body.trim() || tags.trim())) {
        setStatus("Unsaved — enter a title to save");
      }
    } else if (!stored.current && !hasDraftNotice) {
      setStatus("Untouched");
    }

    function warn(e: BeforeUnloadEvent) {
      if (pendingWrites.current || last.current !== normalize(title, body, tags)) e.preventDefault();
    }
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persist(true);
      }
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => {
      if (dirty && title.trim() && navigator.onLine) void persist();
    }, 900);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", onKey);
    };
  }, [title, body, tags]);

  // Restore selection as React commits the text, before a new keyboard or
  // pointer selection can be overwritten by a delayed animation frame.
  const pendingSelection = useRef<[number, number] | null>(null);
  useLayoutEffect(() => {
    const range = pendingSelection.current;
    pendingSelection.current = null;
    if (!range || !area.current) return;
    area.current.focus();
    area.current.setSelectionRange(...range);
  }, [body]);

  function insertSnippet(before: string, after = "", placeholder = "") {
    const a = area.current;
    if (!a) return;
    const start = a.selectionStart;
    const end = a.selectionEnd;
    const selected = body.slice(start, end) || placeholder;
    const next =
      body.slice(0, start) + before + selected + after + body.slice(end);
    const cursorStart = start + before.length;
    pendingSelection.current = [cursorStart, cursorStart + selected.length];
    setBody(next);
  }

  async function finish() {
    // Opening and closing an untouched editor must never show a warning.
    if (!pendingWrites.current && (!isDirty || isBlankNew)) {
      close();
      return;
    }
    if (await persist(true)) {
      close();
      return;
    }
    if (latest.current !== normalize(title, body, tags)) return;
    const ok = await confirmDialog({
      title: "Discard unsaved edits?",
      description: localFailure ? "The draft could not be saved on this device. Closing will lose your changes." :
        "Your latest note edits could not be synced yet. A local draft is kept in this browser, or you can keep editing to save them.",
      confirmLabel: "Close anyway",
      cancelLabel: "Keep editing",
      destructive: true,
    });
    if (ok) close();
  }

  return (
    <Modal title={note ? "Edit note" : "New note"} close={finish} xl>
      {action && <SelectionTask selection={action} lesson={note?.lesson_id || lesson} course={note?.course_id} close={()=>setAction(undefined)} />}
      {selectionCard && <CardFromNote note={selectionCard} close={()=>makeCard(undefined)} />}
      {hasDraftNotice && (
        <div className="practice-notice row wrap">
          <span className="grow">
            Restored an unsaved draft from this device.
          </span>
          <button
            type="button"
            className="link text-xs"
            onClick={() => {
              clearDraft();
              setTitle(initialTitle);
              setBody(initialBody);
              setTags(initialTags);
              setHasDraftNotice(false);
              setSaveFailed(false);
              setStatus(note ? "Saved" : "Untouched");
            }}
          >
            Discard draft
          </button>
        </div>
      )}
      <input
        readOnly={summary}
        aria-label="Note title"
        placeholder="Note title"
        maxLength={200}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="row wrap">
        <div
          className="currio-seg"
          role="tablist"
          aria-label="Editor view mode"
          onKeyDown={(e) =>
            onTabKeyDown(
              e,
              ["split", "edit", "preview"] as const,
              mode,
              setMode,
            )
          }
        >
          {(["split", "edit", "preview"] as const).map((m) => (
            <button
              type="button"
              role="tab"
              className="currio-seg-btn"
              tabIndex={mode === m ? 0 : -1}
              aria-selected={mode === m}
              key={m}
              onClick={() => setMode(m)}
            >
              {mode === m && (
                <motion.span
                  layoutId="note-editor-mode-pill"
                  className="currio-seg-thumb"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                />
              )}
              <span className="currio-seg-label">
                {m === "split" ? "Split" : m === "edit" ? "Write" : "Preview"}
              </span>
            </button>
          ))}
        </div>
        {mode !== "preview" && (
          <div
            className="row !gap-0.5"
            role="toolbar"
            aria-label="Markdown formatting"
          >
            <Icon
              title="Heading"
              onClick={() => insertSnippet("## ", "", "Heading")}
            >
              <Heading2 />
            </Icon>
            <Icon
              title="Bold"
              onClick={() => insertSnippet("**", "**", "bold")}
            >
              <Bold />
            </Icon>
            <Icon
              title="Italic"
              onClick={() => insertSnippet("*", "*", "italic")}
            >
              <Italic />
            </Icon>
            <Icon
              title="Bullet list"
              onClick={() => insertSnippet("- ", "", "Item")}
            >
              <List />
            </Icon>
            <Icon
              title="Checklist"
              onClick={() => insertSnippet("- [ ] ", "", "Task")}
            >
              <CheckSquare />
            </Icon>
            <Icon
              title="Code block"
              onClick={() => insertSnippet("```\n", "\n```", "code")}
            >
              <Code />
            </Icon>
            <Icon
              title="Link"
              onClick={() => insertSnippet("[", "](https://)", "label")}
            >
              <Link2 />
            </Icon>
          </div>
        )}
        {position && mode !== "preview" && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const t = Math.floor(position());
              insertSnippet("[" + time(t) + "](#t=" + t + ") ");
            }}
          >
            <Clock3 />
            Add timestamp
          </Button>
        )}
      </div>

      <div
        className={
          mode === "split" ? "grid grid-cols-1 md:grid-cols-2 gap-4" : "stack"
        }
      >
        {mode !== "preview" && (() => {
          const slashItems = [
            { label: "Heading", hint: "H2", before: "## ", after: "", placeholder: "Heading" },
            { label: "Bullet list", hint: "List", before: "- ", after: "", placeholder: "Item" },
            { label: "Checklist", hint: "Task", before: "- [ ] ", after: "", placeholder: "Task" },
            { label: "Code block", hint: "Code", before: "```\n", after: "\n```", placeholder: "code" },
            { label: "Callout quote", hint: "Note", before: "> ", after: "", placeholder: "Key takeaway" },
            { label: "Link", hint: "URL", before: "[", after: "](https://)", placeholder: "label" },
          ].filter((it) =>
            !slashQuery || it.label.toLowerCase().includes(slashQuery.toLowerCase()),
          );

          function applySlash(it: (typeof slashItems)[number]) {
            const a = area.current;
            if (!a) return;
            const pos = a.selectionStart;
            const match = body.slice(0, pos).match(/(^|\s)\/(\w*)$/);
            const replaceFrom = match ? pos - match[0].length + match[1].length : pos;
            const next =
              body.slice(0, replaceFrom) +
              it.before +
              it.placeholder +
              it.after +
              body.slice(pos);
            const start = replaceFrom + it.before.length;
            pendingSelection.current = [start, start + it.placeholder.length];
            setBody(next);
            setSlashOpen(false);
            setSlashQuery("");
          }

          return (
            <div className="note-editor-wrap">
              {hasSelection && (
                <div
                  className="row wrap !gap-0.5 mb-1.5 px-1.5 py-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow-sm)] w-fit"
                  role="toolbar"
                  aria-label="Selection formatting"
                >
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs font-semibold rounded hover:bg-[var(--surface-secondary)]"
                    onMouseDown={e=>e.preventDefault()}
                    onClick={() => {
                      insertSnippet("**", "**", "bold");
                      setHasSelection(false);
                    }}
                  >
                    B
                  </button>
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs italic rounded hover:bg-[var(--surface-secondary)]"
                    onMouseDown={e=>e.preventDefault()}
                    onClick={() => {
                      insertSnippet("*", "*", "italic");
                      setHasSelection(false);
                    }}
                  >
                    I
                  </button>
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs rounded hover:bg-[var(--surface-secondary)]"
                    onMouseDown={e=>e.preventDefault()}
                    onClick={() => {
                      insertSnippet("`", "`", "code");
                      setHasSelection(false);
                    }}
                  >
                    Code
                  </button>
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs rounded hover:bg-[var(--surface-secondary)]"
                    onMouseDown={e=>e.preventDefault()}
                    onClick={() => {
                      insertSnippet("==", "==", "highlight");
                      setHasSelection(false);
                    }}
                  >
                    Highlight
                  </button>
                  <button
                    type="button"
                    className="px-2 py-0.5 text-xs rounded hover:bg-[var(--surface-secondary)]"
                    onMouseDown={e=>e.preventDefault()}
                    onClick={() => {
                      insertSnippet("[", "](https://)", "label");
                      setHasSelection(false);
                    }}
                  >
                    Link
                  </button>
                  <button type="button" className="btn ghost" disabled={!title.trim()}
                    title={title.trim() ? "Make a flashcard" : "Name the note first"}
                    onMouseDown={e=>e.preventDefault()}
                    onClick={async()=>{
                      const field = area.current;
                      if (!field) return;
                      const text = field.value.slice(field.selectionStart,field.selectionEnd);
                      if (text && await persist(true) && stored.current && mounted.current) {
                        makeCard({...stored.current,body:text});
                      }
                    }}>Flashcard</button>
                  {(["Practice","Revision"] as const).map(kind=>
                    <button key={kind} type="button" className="btn ghost"
                      onMouseDown={e=>e.preventDefault()}
                      onClick={()=>{
                        const field = area.current;
                        const text = field?.value.slice(field.selectionStart,field.selectionEnd);
                        if (text) setAction({kind,text});
                      }}>{kind}</button>
                  )}
                </div>
              )}
              <textarea
                rows={12}
                ref={area}
                aria-label="Note content"
                placeholder="Write in Markdown — type / for quick blocks (headings, checklists, code, callouts)…"
                value={body}
                onSelect={(e) => {
                  const el = e.currentTarget;
                  setHasSelection(el.selectionEnd > el.selectionStart);
                }}
                onBlur={e=>{
                  if (!e.relatedTarget?.closest('[aria-label="Selection formatting"]')) setHasSelection(false);
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  setBody(val);
                  const pos = e.target.selectionStart;
                  const match = val.slice(0, pos).match(/(^|\s)\/(\w*)$/);
                  if (match) {
                    setSlashOpen(true);
                    setSlashQuery(match[2] || "");
                    setSlashIdx(0);
                  } else {
                    setSlashOpen(false);
                    setSlashQuery("");
                  }
                }}
                onKeyDown={(e) => {
                  if (!slashOpen || !slashItems.length) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSlashIdx((i) => (i + 1) % slashItems.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSlashIdx((i) => (i - 1 + slashItems.length) % slashItems.length);
                  } else if (e.key === "Enter" || e.key === "Tab") {
                    e.preventDefault();
                    applySlash(slashItems[slashIdx % slashItems.length]);
                  } else if (e.key === "Escape") {
                    e.preventDefault();
                    setSlashOpen(false);
                  }
                }}
                className="font-mono text-sm w-full"
              />
              {slashOpen && slashItems.length > 0 && (
                <div className="slash-menu" role="listbox" aria-label="Insert Markdown block">
                  <div className="cmd-group-label">Insert block</div>
                  {slashItems.map((it, i) => (
                    <button
                      key={it.label}
                      type="button"
                      role="option"
                      aria-selected={i === slashIdx % slashItems.length}
                      className={"slash-item" + (i === slashIdx % slashItems.length ? " is-active" : "")}
                      onMouseEnter={() => setSlashIdx(i)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        applySlash(it);
                      }}
                    >
                      <span className="grow text-left">{it.label}</span>
                      <span className="cmd-item-badge">{it.hint}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
        {mode !== "edit" && (
          <div className="card min-h-[16rem] max-h-[24rem] overflow-y-auto">
            {body.trim() ? (
              <Render body={body} />
            ) : (
              <small>Live Markdown preview appears here.</small>
            )}
          </div>
        )}
      </div>

      <input
        aria-label="Tags"
        placeholder="Tags, separated by commas"
        maxLength={255}
        value={tags}
        onChange={(e) => setTags(e.target.value)}
      />
      <div className="row wrap">
        <small className="grow" role="status">
          {localFailure && isDirty ? "Local storage full or unavailable. Keep this editor open." :
            status === "Offline draft" ? "Offline — saved locally" :
            status === "Unsaved changes" ? "Editing" : status}
        </small>
        {saveFailed && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => void persist(true)}
          >
            <RefreshCw />
            Retry save
          </Button>
        )}
        <Button
          disabled={!title.trim()}
          onClick={async () => {
            if (await persist(true)) close();
          }}
        >
          Save note
        </Button>
      </div>
    </Modal>
  );
}

function CardFromNote({ note, close }: { note: Note; close: () => void }) {
  const decks = useData<Deck[]>("decks");
  const [busy,setBusy] = useState(false);
  const createdDeck = useRef("");
  return (
    <Modal title="Create flashcard from note" close={close} lockClose={busy}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          if (busy || !d.front.trim() || !d.back.trim()) return;
          setBusy(true);
          try {
          let deckId = d.deck_id || createdDeck.current;
          if (!deckId) {
            const created = await save<Deck>("decks", {
              title: d.new_deck || "From Notes",
              course_id: note.course_id || null,
            });
            if (!created) return;
            deckId = created.id;
            createdDeck.current = deckId;
          }
          if (
            await save("cards", {
              deck_id: deckId,
              note_id: note.id,
              lesson_id: note.lesson_id,
              kind: d.kind,
              front: d.front,
              back: d.back,
              code_language: d.code_language || "",
            })
          ) {
            toast.success("Flashcard added to revision queue");
            close();
          }
          } finally { setBusy(false); }
        }}
      >
        <label>
          Deck
          <select name="deck_id" defaultValue={decks.data?.[0]?.id || ""}>
            <option value="">Create new deck…</option>
            {decks.data?.map((dk) => (
              <option key={dk.id} value={dk.id}>
                {dk.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          New deck title (if creating)
          <input name="new_deck" placeholder="e.g. Python Core Concepts" />
        </label>
        <label>
          Card type
          <select name="kind" defaultValue="qa">
            <option value="qa">Q&amp;A</option>
            <option value="concept">Concept</option>
            <option value="code">Code</option>
          </select>
        </label>
        <label>
          Front (prompt / question)
          <input name="front" required defaultValue={note.title} />
        </label>
        <label>
          Back (answer / explanation)
          <textarea name="back" rows={5} required defaultValue={note.body} />
        </label>
        <label>
          Code language (optional)
          <input name="code_language" placeholder="python" />
        </label>
        <Button disabled={busy}>{busy ? "Saving…" : "Save flashcard"}</Button>
      </form>
    </Modal>
  );
}

function cache(note: Note): boolean {
  const uid = useAuth.getState().user?.id;
  if (!uid) return false;
  return writeOfflineNote({ note, uid });
}

export default function Notes({ lesson, position, seek }: Props) {
  const nav = useNavigate(),
    [edit, set] = useState<Note | null>(),
    [cardNote, setCardNote] = useState<Note | null>(null),
    [selectedId, setSelectedId] = useState<string>(
      () => new URLSearchParams(location.search).get("note") || "",
    ),
    [query, search] = useState(""),
    [course, filter] = useState("");
  const list = useData<Summary[]>("courses?sort=name", !lesson);
  const { data, error } = useData<Note[]>(
    "notes?q=" +
      encodeURIComponent(useDebounce(query)) +
      (lesson ? "&lesson_id=" + lesson : course ? "&course_id=" + course : ""),
  );
  const activeNote =
    data?.find((n) => n.id === selectedId) || data?.[0] || null;

  function renderNoteActions(n: Note) {
    return (
      <div className="row !gap-0">
        <Icon
          title={n.pinned ? "Unpin" : "Pin"}
          onClick={() => save("notes/" + n.id, { pinned: !n.pinned }, "PATCH")}
        >
          <Pin fill={n.pinned ? "currentColor" : "none"} />
        </Icon>
        <Icon title="Edit note" onClick={() => set(n)}>
          <Pencil />
        </Icon>
        <ActionMenu
          label={"Actions for note " + n.title}
          items={[
            {
              label: "Edit note",
              icon: <Pencil />,
              onSelect: () => set(n),
            },
            {
              label: n.pinned ? "Unpin note" : "Pin note",
              icon: <Pin />,
              onSelect: () =>
                save("notes/" + n.id, { pinned: !n.pinned }, "PATCH"),
            },
            {
              label: "Create flashcard",
              icon: <Layers />,
              onSelect: () => setCardNote(n),
            },
            {
              label: "Duplicate note",
              icon: <Copy />,
              onSelect: async () => {
                const dup = await save<Note>("notes", {
                  title: `${n.title} (copy)`.slice(0, 200),
                  body: n.body,
                  tags: n.tags,
                  lesson_id: n.lesson_id || null,
                });
                if (dup) toast.success("Note duplicated");
              },
            },
            {
              label: "Copy Markdown",
              icon: <Copy />,
              separatorBefore: true,
              onSelect: async () => {
                try {
                  await navigator.clipboard.writeText(
                    `# ${n.title}\n\n${n.body}`,
                  );
                  toast.success("Copied Markdown to clipboard");
                } catch {
                  toast.error("Could not copy to clipboard");
                }
              },
            },
            {
              label: "Export Markdown",
              icon: <Download />,
              onSelect: () =>
                download(n.title + ".md", "# " + n.title + "\n\n" + n.body),
            },
            {
              label: "Save for offline use",
              icon: <WifiOff />,
              onSelect: () => {
                if (cache(n)) {
                  toast.success(
                    "Saved offline in plain text on this device. Sign out to clear.",
                  );
                } else {
                  toast.error(
                    "Could not save offline copy. Browser storage may be full or restricted.",
                  );
                }
              },
            },
            {
              label: "Delete note",
              icon: <Trash2 />,
              destructive: true,
              separatorBefore: true,
              onSelect: async () => {
                if (
                  await remove("notes/" + n.id, n.title, {
                    title: "Delete note?",
                    description:
                      "This permanently deletes this note and clears any offline copy stored in this browser.",
                    confirmLabel: "Delete note",
                  })
                ) {
                  const uid = useAuth.getState().user?.id;
                  if (uid) removeOfflineNote(uid, n.id);
                }
              },
            },
          ]}
        />
      </div>
    );
  }

  function renderNoteBody(n: Note) {
    return (
      <Render
        body={n.body}
        seek={
          seek ||
          (n.course_id && n.lesson_id
            ? (t) =>
                nav(
                  "/courses/" +
                    n.course_id +
                    "/learn/" +
                    n.lesson_id +
                    "?t=" +
                    t,
                )
            : undefined)
        }
      />
    );
  }

  return (
    <div className="stack">
      <div className="row wrap">
        <h2 className="grow">My Notes</h2>
        <Button onClick={() => set(null)}>
          <Plus />
          New note
        </Button>
      </div>
      <div className={lesson ? "stack" : "pair"}>
        <input
          placeholder="Search notes or tags"
          aria-label="Search notes"
          onChange={(e) => search(e.target.value)}
        />
        {!lesson && (
          <select
            aria-label="Course filter"
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All courses</option>
            {list.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </div>
      {!data ? (
        <NotesSkeleton error={error} />
      ) : !data.length ? (
        <section className="card stack">
          <h3>{query || course ? "No matching notes" : "No notes here yet"}</h3>
          {query || course ? <p>Try a different search or course.</p> : <>
            <p>Capture a concept, code snippet or timestamp as you study.</p>
            <Button className="w-fit" variant="secondary" onClick={()=>set(null)}>Write your first note</Button>
          </>}
        </section>
      ) : lesson ? (
        data.map((n) => (
          <article key={n.id} className="card stack">
            <div className="row wrap">
              <h3 className="grow">
                {n.pinned ? "Pinned · " : ""}
                {n.title}
              </h3>
              {renderNoteActions(n)}
            </div>
            {renderNoteBody(n)}
            {n.tags && <small>{n.tags}</small>}
          </article>
        ))
      ) : (
        <div className="notes-split">
          <aside className="notes-list-pane fx-edge-scroll" aria-label="Notes list">
            {data.map((n) => {
              const selected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={
                    "note-list-item" + (selected ? " is-selected" : "")
                  }
                  onClick={() => setSelectedId(n.id)}
                >
                  <div className="row">
                    <span className="font-medium text-sm truncate grow">
                      {n.pinned ? "Pinned · " : ""}
                      {n.title}
                    </span>
                  </div>
                  <small className="truncate opacity-80">
                    {n.body.replace(/[#*`>\[\]()]/g, "").trim() || "Empty note"}
                  </small>
                </button>
              );
            })}
          </aside>
          {activeNote && (
            <article className="notes-detail-pane stack">
              <div className="row wrap">
                <div className="grow min-w-0">
                  <h3 className="truncate">
                    {activeNote.pinned ? "Pinned · " : ""}
                    {activeNote.title}
                  </h3>
                  {activeNote.tags && <small>{activeNote.tags}</small>}
                </div>
                {renderNoteActions(activeNote)}
              </div>
              {activeNote.body.trim() ? (
                renderNoteBody(activeNote)
              ) : (
                <p className="text-sm">
                  This note is empty. Click Edit to write in Markdown.
                </p>
              )}
              <div className="row wrap pt-2 border-t border-[var(--line)]">
                <Button variant="secondary" onClick={() => set(activeNote)}>
                  <Pencil />
                  Edit note
                </Button>
                <Button variant="ghost" onClick={() => setCardNote(activeNote)}>
                  <Layers />
                  Create flashcard
                </Button>
                <CopyConfirmButton
                  label="Copy Markdown"
                  copiedLabel="Copied"
                  onCopy={() => {
                    void navigator.clipboard
                      .writeText(`# ${activeNote.title}\n\n${activeNote.body}`)
                      .catch(() =>
                        toast.error("Could not copy to clipboard"),
                      );
                  }}
                />
              </div>
            </article>
          )}
        </div>
      )}
      {edit !== undefined && (
        <Editor
          note={edit || undefined}
          lesson={lesson}
          position={position}
          close={() => set(undefined)}
        />
      )}
      {cardNote && (
        <CardFromNote note={cardNote} close={() => setCardNote(null)} />
      )}
    </div>
  );
}

export function Summary({ lesson }: { lesson: string }) {
  const { data, error } = useData<Note[]>("notes?lesson_id=" + lesson);
  const [edit, set] = useState(false);
  const n = data?.find((x) => x.title === "Personal summary");
  if (!data) return <NotesSkeleton error={error} />;
  return (
    <section className="stack">
      <h3>Personal summary</h3>
      {n ? (
        <Render body={n.body} />
      ) : (
        <p>What did you learn? Capture the main ideas in your own words.</p>
      )}
      <Button variant="secondary" onClick={() => set(true)}>
        {n ? "Edit summary" : "Write summary"}
      </Button>
      {edit && (
        <Editor note={n} lesson={lesson} summary close={() => set(false)} />
      )}
    </section>
  );
}
