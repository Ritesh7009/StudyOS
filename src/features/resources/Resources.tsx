import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Trash2,
  Plus,
  Pencil,
  ExternalLink,
  Star,
  Download,
  Upload,
  Unlink,
  FolderMinus,
  LayoutGrid,
  List,
  Copy,
  Video,
  ListVideo,
  FileText,
  BookOpen,
  Code2,
  Globe,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove, qc, download } from "../../services/api";
import { manageResourceCollection } from "../../services/firestoreApi";
import { confirmDialog } from "../../stores/confirm";
import { validateSafeUrl } from "../../lib/validation";
import { Button } from "../../components/ui/button";
import { Icon, Modal, values } from "../../components/ui/common";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import ActionMenu from "../../components/ui/ActionMenu";
import { CopyConfirmButton } from "../../components/ui/effects";
import {
  safeHref,
  type Full,
  type Item,
  type Resource,
  type Summary,
} from "../../types";
import useDebounce from "../../hooks/useDebounce";

export function LessonSelect({
  initial,
  required = false,
}: {
  initial?: string;
  required?: boolean;
}) {
  const [id, set] = useState(""),
    courses = useData<Summary[]>("courses?sort=name"),
    c = useData<Full>("courses/" + id, !!id);
  return (
    <div className="pair">
      <label>
        Course
        <select onChange={(e) => set(e.target.value)}>
          <option value="">Choose a course</option>
          {courses.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        Lesson
        <select name="lesson_id" required={required}>
          <option value={initial || ""}>
            {initial ? "Keep current lesson" : "Select lesson"}
          </option>
          {c.data?.modules.map((m) => (
            <optgroup key={m.id} label={m.title}>
              {m.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </div>
  );
}

const RESOURCE_KINDS = [
  "Personal link",
  "YouTube video",
  "YouTube playlist",
  "Documentation",
  "Article",
  "GitHub",
  "PDF",
  "External course",
];

function safeHost(raw: string): string {
  try {
    return new URL(raw).hostname;
  } catch {
    return "link";
  }
}

function kindIcon(kind: string) {
  let glyph = <Link2 aria-hidden="true" />;
  switch (kind) {
    case "YouTube video":
      glyph = <Video aria-hidden="true" />;
      break;
    case "YouTube playlist":
      glyph = <ListVideo aria-hidden="true" />;
      break;
    case "Documentation":
      glyph = <BookOpen aria-hidden="true" />;
      break;
    case "GitHub":
      glyph = <Code2 aria-hidden="true" />;
      break;
    case "PDF":
    case "Article":
      glyph = <FileText aria-hidden="true" />;
      break;
    case "External course":
      glyph = <Globe aria-hidden="true" />;
      break;
  }
  return <span className="resource-icon-tile">{glyph}</span>;
}

function ResourceModal({
  edit,
  lesson,
  existing,
  collections,
  close,
}: {
  edit: Resource | null;
  lesson?: string;
  existing: Resource[];
  collections: string[];
  close: () => void;
}) {
  const initialTitle = edit?.title || "";
  const initialUrl = edit?.url || "";
  const initialDescription = edit?.description || "";
  const initialCollection = edit?.collection || "";
  const initialTags = edit?.tags || "";
  const initialKind = edit?.kind || RESOURCE_KINDS[0];
  const initialFavorite = Boolean(edit?.favorite);

  const [title, setTitle] = useState(initialTitle);
  const [url, setUrl] = useState(initialUrl);
  const [description, setDescription] = useState(initialDescription);
  const [collection, setCollection] = useState(initialCollection);
  const [tags, setTags] = useState(initialTags);
  const [kind, setKind] = useState(initialKind);
  const [favorite, setFavorite] = useState(initialFavorite);
  const [touched, setTouched] = useState<{ title?: boolean; url?: boolean }>({});
  const [busy, setBusy] = useState(false);

  const isDirty =
    title !== initialTitle ||
    url !== initialUrl ||
    description !== initialDescription ||
    collection !== initialCollection ||
    tags !== initialTags ||
    kind !== initialKind ||
    favorite !== initialFavorite;

  const titleError = !title.trim() ? "Resource title is required." : title.trim().length > 200 ? "Maximum 200 characters." : "";
  const urlCheck = validateSafeUrl(url, true);
  const urlError = !urlCheck.ok ? urlCheck.error : "";
  const isValid = !titleError && urlCheck.ok;

  const normalizedUrl = urlCheck.ok ? urlCheck.value.replace(/\/+$/, "").toLowerCase() : "";
  const duplicate =
    normalizedUrl &&
    existing.find(
      (r) =>
        r.id !== edit?.id &&
        r.url.trim().replace(/\/+$/, "").toLowerCase() === normalizedUrl,
    );

  return (
    <Modal
      title={edit ? "Edit resource" : "Add resource"}
      close={close}
      lockClose={busy}
      dirty={isDirty}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched({ title: true, url: true });
          if (!isValid || !urlCheck.ok) {
            const first = e.currentTarget.querySelector<HTMLElement>('[aria-invalid="true"]');
            first?.focus();
            return;
          }
          setBusy(true);
          const ok = await save(
            edit ? "resources/" + edit.id : "resources",
            {
              title: title.trim(),
              url: urlCheck.value,
              description: description.trim().slice(0, 2000),
              collection: collection.trim().slice(0, 80),
              tags: tags.trim().slice(0, 255),
              kind,
              favorite,
              lessons: edit?.lessons || (lesson ? [lesson] : []),
            },
            edit ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) close();
        }}
      >
        <label>
          <span>Title <span aria-hidden="true" className="danger-text">*</span></span>
          <input
            name="title"
            required
            maxLength={200}
            value={title}
            aria-invalid={Boolean(touched.title && titleError)}
            onBlur={() => setTouched((t) => ({ ...t, title: true }))}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. MDN Web Docs — Fetch API"
          />
          {touched.title && titleError && (
            <small role="alert" className="danger-text">{titleError}</small>
          )}
        </label>

        <label>
          <span>URL <span aria-hidden="true" className="danger-text">*</span></span>
          <input
            name="url"
            maxLength={2000}
            type="url"
            required
            value={url}
            aria-invalid={Boolean(touched.url && urlError)}
            onBlur={() => setTouched((t) => ({ ...t, url: true }))}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com/resource"
          />
          {touched.url && urlError && (
            <small role="alert" className="danger-text">{urlError}</small>
          )}
          {!urlError && duplicate && (
            <small className="amber">
              Already saved as “{duplicate.title}”. You can still save if intentional.
            </small>
          )}
        </label>

        <label>
          Description
          <textarea
            name="description"
            rows={3}
            maxLength={2000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Why is this resource useful? Key chapters or notes."
          />
        </label>

        <div className="pair">
          <label>
            Collection
            <input
              name="collection"
              list="currio-resource-collections"
              maxLength={80}
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              placeholder="e.g. Backend Docs"
            />
            <datalist id="currio-resource-collections">
              {collections.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label>
            Tags
            <input
              name="tags"
              maxLength={255}
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              placeholder="http, docs, reference"
            />
          </label>
        </div>

        <label>
          Type
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
            {RESOURCE_KINDS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>

        <label className="row">
          <input
            type="checkbox"
            name="favorite"
            checked={favorite}
            onChange={(e) => setFavorite(e.target.checked)}
          />
          Mark as favorite
        </label>

        <Button disabled={busy || !isValid}>
          {busy ? "Saving…" : "Save resource"}
        </Button>
      </form>
    </Modal>
  );
}

export default function Resources({ lesson }: { lesson?: string }) {
  const [q, search] = useState(""),
    [filter, by] = useState(""),
    [kindFilter, byKind] = useState(""),
    [onlyFav, setOnlyFav] = useState(false),
    [sort, order] = useState("updated"),
    [edit, set] = useState<Resource | null>(),
    [checked, select] = useState<string[]>([]),
    [attach, move] = useState(false),
    [viewMode, setViewMode] = useState<"list" | "grid">(() => {
      try {
        return localStorage.getItem("currio:resources-view") === "grid"
          ? "grid"
          : "list";
      } catch {
        return "list";
      }
    });
  const fileRef = useRef<HTMLInputElement>(null);

  function changeView(next: "list" | "grid") {
    setViewMode(next);
    try {
      localStorage.setItem("currio:resources-view", next);
    } catch {
      // ignore storage errors
    }
  }

  const { data, error } = useData<Resource[]>(
    "resources?q=" +
      encodeURIComponent(useDebounce(q)) +
      "&sort=" +
      sort,
  );
  const items = data?.filter(
    (r) =>
      (!lesson || r.lessons.includes(lesson)) &&
      (!filter || r.collection === filter) &&
      (!kindFilter || r.kind === kindFilter) &&
      (!onlyFav || r.favorite),
  );

  const selected = items?.filter((r) => checked.includes(r.id)) ?? [];
  async function bulk(id?: string) {
    if (!selected.length) return;
    if (!id) {
      const ok = await confirmDialog({
        title: "Delete selected resources?",
        description: `Permanently delete ${selected.length} selected resource${selected.length === 1 ? "" : "s"} from your library and unlink them from all lessons.`,
        confirmLabel: "Delete resources",
        destructive: true,
      });
      if (!ok) return;
    }
    const failed = [];
    for (const r of selected) {
      const saved = await save(
          "resources/" + r.id,
          id ? { lessons: [...new Set([...r.lessons, id])] } : undefined,
          id ? "PATCH" : "DELETE",
          false,
      );
      if (saved === undefined) failed.push(r.id);
    }
    await qc.invalidateQueries({ predicate: q => /^(resources|search|analytics)\b/.test(String(q.queryKey[0])) });
    select(failed);
    if (failed.length) toast.error(`${failed.length} resources could not be updated. Retry the selection.`);
    move(false);
  }

  async function importJson(file: File) {
    try {
      const parsed = JSON.parse(await file.text());
      if (!Array.isArray(parsed)) throw new Error("Expected a JSON array of resources");
      let created = 0,
        skipped = 0;
      for (const r of parsed) {
        if (!r?.title || !r?.url) {
          skipped++;
          continue;
        }
        const ok = await save(
          "resources",
          {
            title: String(r.title),
            url: String(r.url),
            kind: String(r.kind || "Personal link"),
            collection: String(r.collection || ""),
            tags: String(r.tags || ""),
            description: String(r.description || ""),
            favorite: !!r.favorite,
            lessons: [],
          },
          "POST",
          false,
        );
        if (ok) created++;
        else skipped++;
      }
      toast.success(`Imported ${created} resource(s)` + (skipped ? `, skipped ${skipped}` : ""));
      await qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("resources") });
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <div className="stack">
      <div className="row wrap">
        <h2 className="grow">Resource Library</h2>
        {!lesson && (
          <>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = "";
              }}
            />
            <ActionMenu
              label="Import or export resources"
              items={[
                {
                  label: "Import JSON",
                  icon: <Upload />,
                  onSelect: () => fileRef.current?.click(),
                },
                {
                  label: "Export JSON",
                  icon: <Download />,
                  disabled: !data?.length,
                  onSelect: () => download("currio-resources.json", data || []),
                },
              ]}
            />
          </>
        )}
        {!lesson && (
          <div className="view-toggle" role="group" aria-label="Resource layout">
            <button
              type="button"
              aria-pressed={viewMode === "list"}
              aria-label="List view"
              title="List view"
              onClick={() => changeView("list")}
            >
              <List className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "grid"}
              aria-label="Grid view"
              title="Grid view"
              onClick={() => changeView("grid")}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>
          </div>
        )}
        <Button onClick={() => set(null)}>
          <Plus />
          Add resource
        </Button>
      </div>
      <div className="filters">
        <input
          placeholder="Search resources"
          aria-label="Search resources"
          onChange={(e) => search(e.target.value)}
        />
        <select aria-label="Collection" onChange={(e) => by(e.target.value)}>
          <option value="">All collections</option>
          {[...new Set(data?.map((r) => r.collection).filter(Boolean))].map(
            (t) => (
              <option key={t}>{t}</option>
            ),
          )}
        </select>
        <select aria-label="Type" onChange={(e) => byKind(e.target.value)}>
          <option value="">All types</option>
          {RESOURCE_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <select
          aria-label="Sort resources"
          onChange={(e) => order(e.target.value)}
        >
          <option value="updated">Recently updated</option>
          <option value="name">Name</option>
        </select>
      </div>
      <div className="row wrap">
        <button
          className="link text-xs"
          aria-pressed={onlyFav}
          onClick={() => setOnlyFav((v) => !v)}
        >
          {onlyFav ? "Showing favorites only" : "Filter favorites"}
        </button>
        {!lesson && filter && (
          <button
            className="link text-xs row !gap-1"
            onClick={async () => {
              await confirmDialog({
                title: "Remove collection label?",
                itemName: filter,
                description:
                  "Clears this collection label from its resources. No resources will be deleted.",
                confirmLabel: "Remove label",
                onConfirm: async () => {
                  const res = await manageResourceCollection(filter, null);
                  await qc.invalidateQueries();
                  by("");
                  toast.success(`Updated ${res.updated} resource(s)`);
                },
              });
            }}
          >
            <FolderMinus className="w-3.5 h-3.5" />
            Remove collection “{filter}”
          </button>
        )}
        {!lesson && (
          <small>
            PDFs are stored as external URLs rather than uploaded files.
          </small>
        )}
      </div>

      {!!selected.length && (
        <div className="row wrap">
          <Button onClick={() => move(true)}>Attach to lesson</Button>
          <Button variant="destructive" onClick={() => bulk()}>
            Delete selected
          </Button>
        </div>
      )}

      {!items ? (
        <ListPageSkeleton kind="resources" section error={error} />
      ) : !items.length ? (
        <p>No matching resources. Save a link to keep it close at hand.</p>
      ) : (
        <div className={!lesson && viewMode === "grid" ? "resource-grid" : ""}>
          {items.map((r) => {
            const href = safeHref(r.url);
            const isGrid = !lesson && viewMode === "grid";
            return (
              <div
                key={r.id}
                className={isGrid ? "resource-card" : "line row wrap"}
              >
                <div className={isGrid ? "row items-start" : "contents"}>
                  <input
                    type="checkbox"
                    aria-label={"Select " + r.title}
                    checked={checked.includes(r.id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...checked, r.id]
                          : checked.filter((id) => id !== r.id),
                      )
                    }
                  />
                  <div className="grow basis-40 min-w-0">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="row"
                        onClick={() => {
                          void save("resources/" + r.id + "/access", {}, "POST", false);
                        }}
                      >
                        {kindIcon(r.kind)}
                        <h3 className="truncate">{r.title}</h3>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                    ) : (
                      <div className="row">
                        {kindIcon(r.kind)}
                        <h3 className="truncate">{r.title}</h3>
                      </div>
                    )}
                    <small className="block truncate">
                      {[safeHost(r.url), r.kind, r.collection, r.tags]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                    {!isGrid && r.description && (
                      <p className="text-sm">{r.description}</p>
                    )}
                  </div>
                </div>
                {isGrid && r.description && (
                  <p className="text-sm line-clamp-2 grow">{r.description}</p>
                )}
                <div className={"row !gap-1" + (isGrid ? " justify-end pt-1 border-t border-[var(--line)]" : "")}>
                  {href && (
                    <CopyConfirmButton
                      label="Copy"
                      copiedLabel="Copied"
                      onCopy={() => {
                        void navigator.clipboard.writeText(href).catch(() => {
                          toast.error("Could not copy link");
                        });
                      }}
                    />
                  )}
                  <Icon
                    title={r.favorite ? "Remove favorite" : "Favorite resource"}
                    onClick={() =>
                      save("resources/" + r.id, { favorite: !r.favorite }, "PATCH")
                    }
                  >
                    <Star fill={r.favorite ? "currentColor" : "none"} />
                  </Icon>
                  <ActionMenu
                    label={"Actions for resource " + r.title}
                    items={[
                      {
                        label: "Open link",
                        icon: <ExternalLink />,
                        disabled: !href,
                        onSelect: () => {
                          if (!href) return;
                          void save("resources/" + r.id + "/access", {}, "POST", false);
                          const a = document.createElement("a");
                          a.href = href;
                          a.target = "_blank";
                          a.rel = "noopener noreferrer";
                          a.click();
                        },
                      },
                      {
                        label: "Copy link",
                        icon: <Copy />,
                        disabled: !href,
                        onSelect: async () => {
                          if (!href) return;
                          try {
                            await navigator.clipboard.writeText(href);
                            toast.success("Link copied to clipboard");
                          } catch {
                            toast.error("Could not copy link");
                          }
                        },
                      },
                      {
                        label: "Edit resource",
                        icon: <Pencil />,
                        onSelect: () => set(r),
                      },
                      {
                        label: r.favorite ? "Remove favorite" : "Add to favorites",
                        icon: <Star />,
                        onSelect: () =>
                          save("resources/" + r.id, { favorite: !r.favorite }, "PATCH"),
                      },
                      ...(lesson
                        ? [
                            {
                              label: "Unlink from this lesson",
                              icon: <Unlink />,
                              separatorBefore: true,
                              onSelect: async () => {
                                await save(
                                  "resources/" + r.id,
                                  { lessons: r.lessons.filter((id) => id !== lesson) },
                                  "PATCH",
                                );
                                toast.success("Unlinked from lesson (kept in library)");
                              },
                            },
                          ]
                        : []),
                      {
                        label: "Delete permanently",
                        icon: <Trash2 />,
                        destructive: true,
                        separatorBefore: true,
                        onSelect: async () => {
                          await remove("resources/" + r.id, r.title, {
                            title: "Delete resource?",
                            description:
                              "Permanently removes this resource from your library and unlinks it from all lessons.",
                            confirmLabel: "Delete resource",
                          });
                        },
                      },
                    ]}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {attach && (
        <Modal title="Attach selected resources" close={() => move(false)}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void bulk(values(e.currentTarget).lesson_id);
            }}
          >
            <LessonSelect required />
            <Button>Attach</Button>
          </form>
        </Modal>
      )}
      {edit !== undefined && (
        <ResourceModal
          edit={edit}
          lesson={lesson}
          existing={data || []}
          collections={[
            ...new Set((data || []).map((r) => r.collection).filter(Boolean)),
          ]}
          close={() => set(undefined)}
        />
      )}
    </div>
  );
}

export function Bookmarks() {
  const { data, error } =
    useData<(Item & { course_id: string; lesson_id: string })[]>("bookmarks");
  return (
    <>
      <div>
        <h1>Bookmarks</h1>
        <p className="text-sm">
          Quickly jump back to lessons you saved while studying.
        </p>
      </div>
      {!data ? (
        <ListPageSkeleton section kind="bookmarks" error={error} />
      ) : !data.length ? (
        <div className="card stack">
          <h2>No bookmarks yet</h2>
          <p className="text-sm">
            Bookmark a lesson from the learning workspace to revisit it here.
          </p>
          <div className="row">
            <Button asChild variant="secondary">
              <Link to="/courses">Browse courses</Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="lines">
          {data.map((b) => (
            <div key={b.id} className="line row wrap">
              <BookOpen className="w-4 h-4 muted shrink-0" aria-hidden="true" />
              <Link
                className="grow font-medium text-sm truncate"
                to={"/courses/" + b.course_id + "/learn/" + b.lesson_id}
              >
                {b.title}
              </Link>
              <Button variant="ghost" asChild className="!min-h-[30px] !py-1 !text-xs">
                <Link to={"/courses/" + b.course_id + "/learn/" + b.lesson_id}>
                  Open lesson
                </Link>
              </Button>
              <Icon
                title="Remove bookmark"
                onClick={() => remove("bookmarks/" + b.id, b.title)}
              >
                <Trash2 />
              </Icon>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
