import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, ArrowUp, ArrowDown, Trash2, Pencil } from "lucide-react";
import { useData, save, remove } from "../../services/api";
import { Button } from "../../components/ui/button";
import { Loading, Icon, Modal, values, mins } from "../../components/ui/common";
import { Meter } from "../courses/List";
import type { Summary, Path } from "../../types";
export function PathForm({ path, close }: { path?: Path; close: () => void }) {
  const [ids, set] = useState(path?.courses || []),
    list = useData<Summary[]>("courses?limit=200&sort=name");
  function shift(i: number, d: number) {
    const a = [...ids];
    a.splice(i + d, 0, ...a.splice(i, 1));
    set(a);
  }
  return (
    <Modal title={path ? "Edit path" : "Create learning path"} close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          if (
            await save(
              path ? "paths/" + path.id : "paths",
              { ...d, courses: ids, deadline: d.deadline || null },
              path ? "PATCH" : "POST",
            )
          )
            close();
        }}
      >
        <label>
          Path title
          <input name="title" required defaultValue={path?.title} />
        </label>
        <label>
          Add course
          <select value="" onChange={(e) => set([...ids, e.target.value])}>
            <option value="" disabled>
              Select a course
            </option>
            {list.data
              ?.filter((c) => !ids.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
        </label>
        {ids.map((id, i) => (
          <div className="row" key={id}>
            <span className="grow">
              {i + 1}.{" "}
              {list.data?.find((c) => c.id === id)?.title || "Archived course"}
            </span>
            <Icon title="Move up" disabled={!i} onClick={() => shift(i, -1)}>
              <ArrowUp />
            </Icon>
            <Icon
              title="Move down"
              disabled={i === ids.length - 1}
              onClick={() => shift(i, 1)}
            >
              <ArrowDown />
            </Icon>
            <Icon
              title="Remove course"
              onClick={() => set(ids.filter((x) => x !== id))}
            >
              <Trash2 />
            </Icon>
          </div>
        ))}
        {(["prerequisites", "milestones", "deadline"] as const).map((k) => (
          <label key={k} className="capitalize">
            {k}
            <input
              type={k === "deadline" ? "date" : "text"}
              name={k}
              defaultValue={path?.[k] || ""}
            />
          </label>
        ))}
        <Button>Save path</Button>
      </form>
    </Modal>
  );
}
export default function Paths() {
  const [edit, set] = useState<Path | null>(),
    [map, toggle] = useState(false);
  const { data, error } = useData<Path[]>("paths"),
    courses = useData<Summary[]>("courses?limit=200&sort=name");
  return (
    <>
      <div className="row wrap">
        <h1 className="grow">Learning Paths</h1>
        <Button variant="secondary" onClick={() => toggle(!map)}>
          {map ? "List view" : "Roadmap"}
        </Button>
        <Button onClick={() => set(null)}>
          <Plus />
          New path
        </Button>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <p>Build a roadmap by adding your courses in learning order.</p>
      ) : (
        data.map((p) => {
          const items = p.courses.flatMap(
            (id) => courses.data?.filter((c) => c.id === id) || [],
          );
          const sum = (k: "done" | "total" | "remaining") =>
            items.reduce((n, c) => n + c[k], 0);
          return (
            <section className="card stack" key={p.id}>
              <div className="row">
                <h2 className="grow">{p.title}</h2>
                <Icon title="Edit path" onClick={() => set(p)}>
                  <Pencil />
                </Icon>
                <Icon
                  title="Delete path"
                  onClick={() => remove("paths/" + p.id, p.title)}
                >
                  <Trash2 />
                </Icon>
              </div>
              <p>
                {items.length} active courses · {mins(sum("remaining"))}{" "}
                estimated remaining {p.deadline && " · Due " + p.deadline}
              </p>
              <Meter done={sum("done")} total={sum("total")} />
              {p.prerequisites && <p>Prerequisites · {p.prerequisites}</p>}
              <ol className={map ? "roadmap" : ""}>
                {items.map((c, i) => (
                  <li key={c.id}>
                    <Link className="row line" to={"/courses/" + c.id}>
                      <b>{i + 1}</b>
                      <span className="grow">{c.title}</span>
                      <small>
                        {c.done}/{c.total}
                      </small>
                    </Link>
                  </li>
                ))}
              </ol>
              {p.milestones && <p>Milestones · {p.milestones}</p>}
            </section>
          );
        })
      )}
      {edit !== undefined && (
        <PathForm path={edit || undefined} close={() => set(undefined)} />
      )}
    </>
  );
}
