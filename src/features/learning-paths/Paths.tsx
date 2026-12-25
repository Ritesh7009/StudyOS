import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, ArrowUp, ArrowDown, Trash2, Pencil, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove } from "../../services/api";
import { Button } from "../../components/ui/button";
import { Loading, Icon, Modal, values, mins } from "../../components/ui/common";
import { Meter } from "../courses/List";
import type { Summary, Path, PathEntryMeta, MilestoneItem } from "../../types";

export function PathForm({ path, close }: { path?: Path; close: () => void }) {
  const initialEntries: PathEntryMeta[] =
    path?.entries && path.entries.length
      ? path.entries
      : (path?.courses || []).map((id) => ({
          course_id: id,
          required: true,
          prerequisites: [],
        }));

  const [entries, setEntries] = useState<PathEntryMeta[]>(initialEntries);
  const [milestones, setMilestones] = useState<MilestoneItem[]>(
    path?.milestones_list || [],
  );
  const [newMilestone, setNewMilestone] = useState("");
  const list = useData<Summary[]>("courses?limit=200&sort=name");
  const ids = entries.map((e) => e.course_id);

  function shift(i: number, d: number) {
    const a = [...entries];
    a.splice(i + d, 0, ...a.splice(i, 1));
    setEntries(a);
  }

  return (
    <Modal title={path ? "Edit learning path" : "Create learning path"} close={close} wide>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          if (
            await save(
              path ? "paths/" + path.id : "paths",
              {
                title: d.title,
                description: d.description || "",
                courses: entries.map((x) => x.course_id),
                entries,
                prerequisites: d.prerequisites || "",
                milestones: d.milestones || "",
                milestones_list: milestones,
                deadline: d.deadline || null,
              },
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
          Description
          <textarea
            name="description"
            rows={2}
            defaultValue={path?.description || ""}
            placeholder="Target outcomes and study strategy"
          />
        </label>
        <label>
          Add course to roadmap
          <select
            value=""
            onChange={(e) => {
              if (!e.target.value) return;
              setEntries([
                ...entries,
                { course_id: e.target.value, required: true, prerequisites: [] },
              ]);
            }}
          >
            <option value="">Select a course…</option>
            {list.data
              ?.filter((c) => !ids.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
          </select>
        </label>

        {entries.length > 0 && (
          <div className="stack">
            <small className="font-medium">Course sequence, requirement & prerequisites</small>
            {entries.map((entry, i) => {
              const courseTitle =
                list.data?.find((c) => c.id === entry.course_id)?.title ||
                "Course";
              const other = entries.filter((x) => x.course_id !== entry.course_id);
              return (
                <div className="card stack" key={entry.course_id}>
                  <div className="row wrap">
                    <span className="grow font-medium text-sm">
                      {i + 1}. {courseTitle}
                    </span>
                    <label className="row text-xs">
                      <input
                        type="checkbox"
                        checked={entry.required}
                        onChange={(e) =>
                          setEntries(
                            entries.map((x, idx) =>
                              idx === i ? { ...x, required: e.target.checked } : x,
                            ),
                          )
                        }
                      />
                      Required
                    </label>
                    <Icon title="Move up" disabled={!i} onClick={() => shift(i, -1)}>
                      <ArrowUp />
                    </Icon>
                    <Icon
                      title="Move down"
                      disabled={i === entries.length - 1}
                      onClick={() => shift(i, 1)}
                    >
                      <ArrowDown />
                    </Icon>
                    <Icon
                      title="Remove course"
                      onClick={() =>
                        setEntries(
                          entries
                            .filter((x) => x.course_id !== entry.course_id)
                            .map((x) => ({
                              ...x,
                              prerequisites: x.prerequisites.filter(
                                (p) => p !== entry.course_id,
                              ),
                            })),
                        )
                      }
                    >
                      <Trash2 />
                    </Icon>
                  </div>
                  {other.length > 0 && (
                    <div className="row wrap">
                      <small>Prerequisites:</small>
                      {other.map((o) => {
                        const checked = entry.prerequisites.includes(o.course_id);
                        return (
                          <label key={o.course_id} className="row text-xs">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setEntries(
                                  entries.map((x, idx) =>
                                    idx === i
                                      ? {
                                          ...x,
                                          prerequisites: e.target.checked
                                            ? [...x.prerequisites, o.course_id]
                                            : x.prerequisites.filter(
                                                (p) => p !== o.course_id,
                                              ),
                                        }
                                      : x,
                                  ),
                                )
                              }
                            />
                            {list.data?.find((c) => c.id === o.course_id)?.title ||
                              "Course"}
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="stack">
          <small className="font-medium">Milestones checklist</small>
          <div className="row">
            <input
              placeholder="Add milestone (e.g. Ship REST API project)"
              value={newMilestone}
              onChange={(e) => setNewMilestone(e.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!newMilestone.trim()) return;
                setMilestones([
                  ...milestones,
                  {
                    id: crypto.randomUUID(),
                    title: newMilestone.trim(),
                    done: false,
                  },
                ]);
                setNewMilestone("");
              }}
            >
              Add
            </Button>
          </div>
          {milestones.map((m) => (
            <div className="row line" key={m.id}>
              <input
                type="checkbox"
                checked={m.done}
                onChange={(e) =>
                  setMilestones(
                    milestones.map((x) =>
                      x.id === m.id ? { ...x, done: e.target.checked } : x,
                    ),
                  )
                }
              />
              <span className={"grow text-sm " + (m.done ? "line-through" : "")}>
                {m.title}
              </span>
              <Icon
                title="Remove milestone"
                onClick={() =>
                  setMilestones(milestones.filter((x) => x.id !== m.id))
                }
              >
                <Trash2 />
              </Icon>
            </div>
          ))}
        </div>

        <div className="pair">
          <label>
            General prerequisites
            <input name="prerequisites" defaultValue={path?.prerequisites || ""} />
          </label>
          <label>
            Target deadline
            <input type="date" name="deadline" defaultValue={path?.deadline || ""} />
          </label>
        </div>
        <label>
          Milestone notes
          <input name="milestones" defaultValue={path?.milestones || ""} />
        </label>
        <Button>Save path</Button>
      </form>
    </Modal>
  );
}

export default function Paths() {
  const [edit, set] = useState<Path | null>(),
    [map, toggle] = useState(true),
    [creatingTpl, setCreatingTpl] = useState(false);
  const { data, error } = useData<Path[]>("paths"),
    courses = useData<Summary[]>("courses?limit=200&sort=name");

  async function addTemplate() {
    setCreatingTpl(true);
    const out = await save<Path>("paths/template/python-backend", {});
    setCreatingTpl(false);
    if (out) toast.success("Added Python Backend Engineer roadmap (0% progress)");
  }

  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <h1>Learning Paths</h1>
          <p>Sequence courses with prerequisites, milestones, and target deadlines.</p>
        </div>
        <Button variant="secondary" onClick={() => toggle(!map)}>
          {map ? "List view" : "Roadmap view"}
        </Button>
        <Button
          variant="secondary"
          disabled={creatingTpl}
          onClick={() => void addTemplate()}
        >
          <Sparkles />
          {creatingTpl ? "Adding…" : "Python Backend template"}
        </Button>
        <Button onClick={() => set(null)}>
          <Plus />
          New path
        </Button>
      </div>

      {!data ? (
        <Loading error={error} />
      ) : !data.length ? (
        <div className="card stack">
          <h2>No learning paths yet</h2>
          <p>
            Build a custom roadmap from your courses, or load the optional
            13-course Python Backend Engineer template (starts at 0% progress).
          </p>
          <div className="row wrap">
            <Button onClick={() => set(null)}>Create custom path</Button>
            <Button variant="secondary" disabled={creatingTpl} onClick={() => void addTemplate()}>
              Use Python Backend template
            </Button>
          </div>
        </div>
      ) : (
        data.map((p) => {
          const items = p.courses.flatMap(
            (id) => courses.data?.filter((c) => c.id === id) || [],
          );
          const entryMap = new Map(
            (p.entries || []).map((e) => [e.course_id, e]),
          );
          const sum = (k: "done" | "total" | "remaining") =>
            items.reduce((n, c) => n + c[k], 0);
          return (
            <section className="card stack" key={p.id}>
              <div className="row wrap">
                <div className="grow">
                  <h2>{p.title}</h2>
                  {p.description && <p className="text-sm">{p.description}</p>}
                </div>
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
              <p className="text-sm tabular">
                {items.length} courses · {mins(sum("remaining"))} estimated
                remaining {p.deadline ? " · Due " + p.deadline : ""}
              </p>
              <Meter done={sum("done")} total={sum("total")} />
              {p.prerequisites && (
                <small>Prerequisites · {p.prerequisites}</small>
              )}

              {map ? (
                <div className="roadmap-grid">
                  {items.map((c, i) => {
                    const meta = entryMap.get(c.id);
                    const pct = Math.round((100 * c.done) / (c.total || 1));
                    const prereqNames = (meta?.prerequisites || [])
                      .map((pid) => courses.data?.find((x) => x.id === pid)?.title)
                      .filter(Boolean);
                    return (
                      <Link
                        key={c.id}
                        to={"/courses/" + c.id}
                        className="roadmap-node"
                      >
                        <div className="row">
                          <small className="tabular font-medium">
                            {String(i + 1).padStart(2, "0")}
                          </small>
                          <span className="grow" />
                          <small>
                            {meta && !meta.required ? "Optional" : "Required"}
                          </small>
                        </div>
                        <div className="text-sm font-medium">{c.title}</div>
                        <Meter done={c.done} total={c.total} />
                        <small className="tabular">
                          {c.done}/{c.total} lessons · {pct}%
                        </small>
                        {prereqNames.length > 0 && (
                          <small>Requires: {prereqNames.join(", ")}</small>
                        )}
                      </Link>
                    );
                  })}
                </div>
              ) : (
                <ol>
                  {items.map((c, i) => {
                    const meta = entryMap.get(c.id);
                    return (
                      <li key={c.id}>
                        <Link className="row line" to={"/courses/" + c.id}>
                          <b className="tabular">{i + 1}</b>
                          <span className="grow">{c.title}</span>
                          <small>
                            {meta && !meta.required ? "Optional" : "Required"}
                          </small>
                          <small className="tabular">
                            {c.done}/{c.total}
                          </small>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              )}

              {!!p.milestones_list?.length && (
                <div className="stack">
                  <small className="font-medium">Milestones</small>
                  <div>
                    {p.milestones_list.map((m) => (
                      <label className="row line text-sm" key={m.id}>
                        <input
                          type="checkbox"
                          checked={m.done}
                          onChange={() => {
                            const updated = (p.milestones_list || []).map((x) =>
                              x.id === m.id ? { ...x, done: !x.done } : x,
                            );
                            void save(
                              "paths/" + p.id,
                              { milestones_list: updated },
                              "PATCH",
                            );
                          }}
                        />
                        <span className={m.done ? "line-through" : ""}>
                          {m.title}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              {p.milestones && <small>Notes · {p.milestones}</small>}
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
