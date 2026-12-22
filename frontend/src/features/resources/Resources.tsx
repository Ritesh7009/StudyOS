import { useState } from "react";
import { Link } from "react-router-dom";
import { Trash2, Plus, Pencil, ExternalLink } from "lucide-react";
import { useData, save, remove, qc } from "../../services/api";
import { Button } from "../../components/ui/button";
import { Icon, Loading, Modal, values } from "../../components/ui/common";
import type { Item, Summary, Full } from "../../types";
import useDebounce from "../../hooks/useDebounce";
type Resource = Item & {
  url: string;
  kind: string;
  tags: string;
  collection: string;
  description: string;
  lessons: string[];
};
export function LessonSelect({
  initial,
  required = false,
}: {
  initial?: string;
  required?: boolean;
}) {
  const [id, set] = useState(""),
    courses = useData<Summary[]>("courses?limit=200&sort=name"),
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
export default function Resources({ lesson }: { lesson?: string }) {
  const [q, search] = useState(""),
    [filter, by] = useState(""),
    [sort, order] = useState("updated"),
    [edit, set] = useState<Resource | null>(),
    [checked, select] = useState<string[]>([]),
    [attach, move] = useState(false);
  const { data, error } = useData<Resource[]>(
    "resources?limit=500&q=" +
      encodeURIComponent(useDebounce(q)) +
      "&sort=" +
      sort,
  );
  const items = data?.filter(
    (r) =>
      (!lesson || r.lessons.includes(lesson)) &&
      (!filter || r.collection === filter),
  );
  async function bulk(id?: string) {
    if (!id && !confirm("Delete selected resources?")) return;
    for (const r of data || [])
      if (checked.includes(r.id))
        await save(
          "resources/" + r.id,
          id ? { lessons: [...new Set([...r.lessons, id])] } : undefined,
          id ? "PATCH" : "DELETE",
          false,
        );
    await qc.invalidateQueries();
    select([]);
    move(false);
  }
  return (
    <div className="stack">
      <div className="row wrap">
        <h2 className="grow">Resource Library</h2>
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
        <select
          aria-label="Sort resources"
          onChange={(e) => order(e.target.value)}
        >
          <option value="updated">Recently updated</option>
          <option value="name">Name</option>
        </select>
      </div>
      {!!checked.length && (
        <div className="row">
          <Button onClick={() => move(true)}>Attach to lesson</Button>
          <Button variant="destructive" onClick={() => bulk()}>
            Delete selected
          </Button>
        </div>
      )}
      {!items ? (
        <Loading error={error} />
      ) : !items.length ? (
        <p>No matching resources. Save a link to keep it close at hand.</p>
      ) : (
        items.map((r) => (
          <div key={r.id} className="line row wrap">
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
            <div className="grow basis-40">
              <a href={r.url} target="_blank" rel="noreferrer" className="row">
                <h3>{r.title}</h3>
                <ExternalLink />
              </a>
              <small>
                {[new URL(r.url).hostname, r.kind, r.collection, r.tags]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <p>{r.description}</p>
            </div>
            <Icon title="Edit resource" onClick={() => set(r)}>
              <Pencil />
            </Icon>
            <Icon
              title="Delete resource"
              onClick={() => remove("resources/" + r.id, r.title)}
            >
              <Trash2 />
            </Icon>
          </div>
        ))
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
        <Modal
          title={edit ? "Edit resource" : "Add resource"}
          close={() => set(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              if (
                await save(
                  edit ? "resources/" + edit.id : "resources",
                  {
                    ...values(e.currentTarget),
                    lessons: edit?.lessons || (lesson ? [lesson] : []),
                  },
                  edit ? "PATCH" : "POST",
                )
              )
                set(undefined);
            }}
          >
            {(
              ["title", "url", "description", "collection", "tags"] as const
            ).map((k) => (
              <label className="capitalize" key={k}>
                {k}
                <input
                  name={k}
                  type={k === "url" ? "url" : "text"}
                  required={["title", "url"].includes(k)}
                  defaultValue={edit?.[k]}
                />
              </label>
            ))}
            <label>
              Type
              <select name="kind" defaultValue={edit?.kind}>
                {[
                  "Personal link",
                  "YouTube video",
                  "YouTube playlist",
                  "Documentation",
                  "Article",
                  "GitHub",
                  "PDF",
                  "External course",
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <Button>Save resource</Button>
          </form>
        </Modal>
      )}
    </div>
  );
}
export function Bookmarks() {
  const { data, error } =
    useData<(Item & { course_id: string; lesson_id: string })[]>("bookmarks");
  return (
    <>
      <h1>Bookmarks</h1>
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <p>Bookmark a lesson from the learning workspace to revisit it here.</p>
      ) : (
        data.map((b) => (
          <div key={b.id} className="line row">
            <Link
              className="grow"
              to={"/courses/" + b.course_id + "/learn/" + b.lesson_id}
            >
              {b.title}
            </Link>
            <Icon
              title="Remove bookmark"
              onClick={() => remove("bookmarks/" + b.id, b.title)}
            >
              <Trash2 />
            </Icon>
          </div>
        ))
      )}
    </>
  );
}
