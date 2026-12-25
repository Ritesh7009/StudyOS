import { useEffect, useRef, useState } from "react";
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
import { Icon, Loading, Modal, time, values } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { Button } from "../../components/ui/button";
import { confirmDialog } from "../../stores/confirm";
import { safeHref, type Deck, type Note, type Summary } from "../../types";
import useDebounce from "../../hooks/useDebounce";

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

export function Editor({
  note,
  lesson,
  position,
  close,
  summary,
}: { summary?: boolean; note?: Note; close: () => void } & Props) {
  const [title, setTitle] = useState(
      note?.title || (summary ? "Personal summary" : ""),
    ),
    [body, setBody] = useState(note?.body || ""),
    [tags, setTags] = useState(note?.tags || ""),
    [status, set] = useState(""),
    [mode, setMode] = useState<"split" | "edit" | "preview">("split");
  const area = useRef<HTMLTextAreaElement>(null),
    stored = useRef(note),
    queue = useRef(Promise.resolve(true)),
    last = useRef(JSON.stringify([title, body, tags])),
    latest = useRef(JSON.stringify([title, body, tags]));
  latest.current = JSON.stringify([title, body, tags]);

  function persist() {
    const content = JSON.stringify([title, body, tags]);
    if (!title.trim()) {
      set("Unsaved — enter a title to save");
      return Promise.resolve(false);
    }
    queue.current = queue.current.then(async () => {
      if (content === last.current && stored.current) return true;
      const current = stored.current;
      set("Saving…");
      try {
        const out = await api<Note>(
          current ? "notes/" + current.id : "notes",
          current ? "PATCH" : "POST",
          {
            title,
            body,
            tags,
            lesson_id: current?.lesson_id || lesson || null,
            modified: current?.updated_at,
          },
        );
        stored.current = out;
        last.current = content;
        set(latest.current === content ? "Saved" : "Unsaved changes");
        if (localStorage.getItem("note:" + out.id)) cache(out);
        void qc.invalidateQueries({
          predicate: (q) => String(q.queryKey[0]).startsWith("notes"),
        });
        return true;
      } catch (e) {
        set("Failed: " + (e as Error).message);
        return false;
      }
    });
    return queue.current;
  }

  useEffect(() => {
    const dirty = last.current !== JSON.stringify([title, body, tags]);
    if (dirty && title.trim() && status !== "Saving…") set("Unsaved changes");
    function warn(e: BeforeUnloadEvent) {
      if (last.current !== JSON.stringify([title, body, tags]))
        e.preventDefault();
    }
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void persist();
      }
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => {
      if (dirty && title.trim()) void persist();
    }, 850);
    return () => {
      clearTimeout(t);
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", onKey);
    };
  }, [title, body, tags]);

  async function finish() {
    if (await persist()) {
      close();
      return;
    }
    const ok = await confirmDialog({
      title: "Discard unsaved edits?",
      description: "Your latest note edits could not be saved yet. Closing now will discard them.",
      confirmLabel: "Discard edits",
      cancelLabel: "Keep editing",
      destructive: true,
    });
    if (ok) close();
  }

  return (
    <Modal title={note ? "Edit note" : "New note"} close={finish} wide>
      <input
        readOnly={summary}
        aria-label="Note title"
        placeholder="Note title"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
      <div className="row wrap">
        <div className="tabs row">
          {(["split", "edit", "preview"] as const).map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {m === "split" ? "Split" : m === "edit" ? "Write" : "Preview"}
            </button>
          ))}
        </div>
        {position && mode !== "preview" && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              const t = Math.floor(position()),
                a = area.current;
              if (!a) return;
              const p = a.selectionStart,
                s = "[" + time(t) + "](#t=" + t + ") ";
              setBody(body.slice(0, p) + s + body.slice(a.selectionEnd));
              requestAnimationFrame(() => {
                a.focus();
                a.setSelectionRange(p + s.length, p + s.length);
              });
            }}
          >
            <Clock3 />
            Add timestamp
          </Button>
        )}
      </div>

      <div
        className={
          mode === "split"
            ? "grid grid-cols-1 md:grid-cols-2 gap-4"
            : "stack"
        }
      >
        {mode !== "preview" && (
          <textarea
            rows={12}
            ref={area}
            aria-label="Note content"
            placeholder="Write in Markdown (supports tables, checklists, fenced code blocks, and #t= seek links)…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="font-mono text-sm"
          />
        )}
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
        value={tags}
        onChange={(e) => setTags(e.target.value)}
      />
      <div className="row">
        <small className="grow" role="status">
          {status}
        </small>
        <Button
          disabled={!title.trim()}
          onClick={async () => {
            if (await persist()) close();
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
  return (
    <Modal title="Create flashcard from note" close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          let deckId = d.deck_id;
          if (!deckId) {
            const created = await save<Deck>("decks", {
              title: d.new_deck || "From Notes",
              course_id: note.course_id || null,
            });
            if (!created) return;
            deckId = created.id;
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
        <Button>Save flashcard</Button>
      </form>
    </Modal>
  );
}

function cache(note: Note) {
  localStorage.setItem(
    "note:" + note.id,
    JSON.stringify({ note, uid: useAuth.getState().user!.id }),
  );
}

export default function Notes({ lesson, position, seek }: Props) {
  const nav = useNavigate(),
    [edit, set] = useState<Note | null>(),
    [cardNote, setCardNote] = useState<Note | null>(null),
    [selectedId, setSelectedId] = useState<string>(""),
    [query, search] = useState(""),
    [course, filter] = useState("");
  const list = useData<Summary[]>("courses?limit=200&sort=name", !lesson);
  const { data, error } = useData<Note[]>(
    "notes?q=" +
      encodeURIComponent(useDebounce(query)) +
      (lesson ? "&lesson_id=" + lesson : course ? "&course_id=" + course : "") +
      "&limit=500",
  );
  const activeNote =
    data?.find((n) => n.id === selectedId) || data?.[0] || null;

  function renderNoteActions(n: Note) {
    return (
      <div className="row !gap-0">
        <Icon
          title={n.pinned ? "Unpin" : "Pin"}
          onClick={() =>
            save("notes/" + n.id, { pinned: !n.pinned }, "PATCH")
          }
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
              label: "Export Markdown",
              icon: <Download />,
              separatorBefore: true,
              onSelect: () =>
                download(n.title + ".md", "# " + n.title + "\n\n" + n.body),
            },
            {
              label: "Save for offline use",
              icon: <WifiOff />,
              onSelect: () => {
                cache(n);
                toast.success(
                  "Saved offline in plain text on this device. Sign out to clear.",
                );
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
                  localStorage.removeItem("note:" + n.id);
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
        <Loading error={error} />
      ) : !data.length ? (
        <p>No notes here yet. Capture concepts, code snippets, or timestamps as you study.</p>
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
          <aside className="notes-list-pane" aria-label="Notes list">
            {data.map((n) => {
              const selected = activeNote?.id === n.id;
              return (
                <button
                  key={n.id}
                  type="button"
                  className={"note-list-item" + (selected ? " is-selected" : "")}
                  onClick={() => setSelectedId(n.id)}
                >
                  <div className="row">
                    <span className="font-medium text-sm truncate grow">
                      {n.pinned ? "Pinned · " : ""}
                      {n.title}
                    </span>
                  </div>
                  <small className="truncate">
                    {n.body.replace(/[#*`>\[\]()]/g, "").trim() || "Empty note"}
                  </small>
                  {n.tags && <small className="truncate">{n.tags}</small>}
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
                <Button
                  variant="ghost"
                  onClick={() => setCardNote(activeNote)}
                >
                  <Layers />
                  Create flashcard
                </Button>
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
  if (!data) return <Loading error={error} />;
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
