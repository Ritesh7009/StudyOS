import { ListPageSkeleton } from "../../components/ui/Skeletons";
import { templates, type RoadmapTemplate } from "./templates";
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Pencil,
  Sparkles,
  Copy,
  Archive,
  ArchiveRestore,
} from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove } from "../../services/api";
import { Button } from "../../components/ui/button";
import { Icon, Modal, values, mins } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { Meter } from "../courses/List";
import { SpotlightCard } from "../../components/ui/effects";
import type { Summary, Path, PathEntryMeta, MilestoneItem } from "../../types";

function hasPrerequisiteCycle(entries: PathEntryMeta[] | undefined): boolean {
  if (!entries?.length) return false;
  const map = new Map(entries.map((e) => [e.course_id, e.prerequisites || []]));
  const state = new Map<string, 1 | 2>(); // 1 visiting, 2 visited
  const dfs = (id: string): boolean => {
    const s = state.get(id);
    if (s === 1) return true;
    if (s === 2) return false;
    state.set(id, 1);
    for (const pre of map.get(id) || []) {
      if (map.has(pre) && dfs(pre)) return true;
    }
    state.set(id, 2);
    return false;
  };
  for (const id of map.keys()) {
    if (dfs(id)) return true;
  }
  return false;
}

export function PathForm({
  path,
  close,
  template,
}: {
  path?: Path;
  close: () => void;
  template?: RoadmapTemplate;
}) {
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
    () =>
      path?.milestones_list ||
      template?.stages.map(([topic, objective, title]) => ({
        id: crypto.randomUUID(),
        title,
        topic,
        objective,
        done: false,
      })) ||
      [],
  );
  const [newMilestone, setNewMilestone] = useState("");
  const list = useData<Summary[]>("courses?sort=name");
  const ids = entries.map((e) => e.course_id);

  function shift(i: number, d: number) {
    const a = [...entries];
    a.splice(i + d, 0, ...a.splice(i, 1));
    setEntries(a);
  }

  return (
    <Modal
      title={path ? "Edit learning path" : "Create learning path"}
      close={close}
      wide
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          if (hasPrerequisiteCycle(entries))
            return void toast.error(
              "Remove circular prerequisites before saving.",
            );
          if (newMilestone.trim())
            return void toast.error(
              "Add the milestone or clear its text before saving.",
            );
          const linked = [...entries];
          for (const m of milestones)
            if (m.course_id && !linked.some((x) => x.course_id === m.course_id))
              linked.push({
                course_id: m.course_id,
                required: true,
                prerequisites: [],
              });
          if (
            await save(
              path ? "paths/" + path.id : "paths",
              {
                title: d.title,
                description: d.description || "",
                courses: linked.map((x) => x.course_id),
                entries: linked,
                prerequisites: d.prerequisites || "",
                milestones: d.milestones || "",
                milestones_list: milestones,
                deadline: d.deadline || null,
                ...(path ? { archived: d.archived === "on" } : {}),
              },
              path ? "PATCH" : "POST",
            )
          )
            close();
        }}
      >
        {template && (
          <p>
            Editable roadmap only. Attach your courses to each stage and choose
            target dates.
          </p>
        )}
        <label>
          Path title
          <input
            type="hidden"
            readOnly
            value={JSON.stringify([entries, milestones])}
          />
          <input
            name="title"
            required
            defaultValue={path?.title || template?.title}
          />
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
                {
                  course_id: e.target.value,
                  required: true,
                  prerequisites: [],
                },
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
            <small className="font-medium">
              Course sequence, requirement & prerequisites
            </small>
            {entries.map((entry, i) => {
              const courseTitle =
                list.data?.find((c) => c.id === entry.course_id)?.title ||
                "Course";
              const other = entries.filter(
                (x) => x.course_id !== entry.course_id,
              );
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
                              idx === i
                                ? { ...x, required: e.target.checked }
                                : x,
                            ),
                          )
                        }
                      />
                      Required
                    </label>
                    <Icon
                      title="Move up"
                      disabled={!i}
                      onClick={() => shift(i, -1)}
                    >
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
                        const checked = entry.prerequisites.includes(
                          o.course_id,
                        );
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
                            {list.data?.find((c) => c.id === o.course_id)
                              ?.title || "Course"}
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
                aria-label={"Completed " + m.title}
                onChange={(e) =>
                  setMilestones(
                    milestones.map((x) =>
                      x.id === m.id ? { ...x, done: e.target.checked } : x,
                    ),
                  )
                }
              />
              <div className="stack grow">
                {m.topic !== undefined && (
                  <>
                    <label>
                      Stage
                      <input
                        value={m.topic}
                        required
                        maxLength={120}
                        onChange={(e) =>
                          setMilestones(
                            milestones.map((x) =>
                              x === m ? { ...m, topic: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Objective
                      <input
                        value={m.objective || ""}
                        maxLength={300}
                        onChange={(e) =>
                          setMilestones(
                            milestones.map((x) =>
                              x === m ? { ...m, objective: e.target.value } : x,
                            ),
                          )
                        }
                      />
                    </label>
                    <div className="pair">
                      <label>
                        Attach course
                        <select
                          value={m.course_id || ""}
                          onChange={(e) =>
                            setMilestones(
                              milestones.map((x) =>
                                x === m
                                  ? { ...m, course_id: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        >
                          <option value="">No course</option>
                          {list.data?.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Target date
                        <input
                          type="date"
                          value={m.deadline || ""}
                          onChange={(e) =>
                            setMilestones(
                              milestones.map((x) =>
                                x === m
                                  ? { ...m, deadline: e.target.value }
                                  : x,
                              ),
                            )
                          }
                        />
                      </label>
                    </div>
                  </>
                )}
                <label>
                  Milestone
                  <input
                    value={m.title}
                    required
                    maxLength={200}
                    onChange={(e) =>
                      setMilestones(
                        milestones.map((x) =>
                          x === m ? { ...m, title: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </label>
              </div>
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
            <input
              name="prerequisites"
              defaultValue={path?.prerequisites || template?.prerequisite || ""}
            />
          </label>
          <label>
            Target deadline
            <input
              type="date"
              name="deadline"
              defaultValue={path?.deadline || ""}
            />
          </label>
        </div>
        <label>
          Milestone notes
          <input name="milestones" defaultValue={path?.milestones || ""} />
        </label>
        {path && (
          <label className="row">
            <input
              type="checkbox"
              name="archived"
              defaultChecked={Boolean(path.archived)}
            />
            Archived
          </label>
        )}
        <Button>Save path</Button>
      </form>
    </Modal>
  );
}

export default function Paths() {
  const [selected, setSelected] = useState(0);
  const [template, preview] = useState<RoadmapTemplate>();
  const [edit, set] = useState<Path | null>(),
    [map, toggle] = useState(true),
    [showArchived, setShowArchived] = useState(false),
    [creatingTpl, setCreatingTpl] = useState(false);
  const { data, error } = useData<Path[]>("paths"),
    courses = useData<Summary[]>("courses?sort=name");

  async function addTemplate() {
    setCreatingTpl(true);
    const out = await save<Path>("paths/template/python-backend", {});
    setCreatingTpl(false);
    if (out)
      toast.success("Added Python Backend Engineer roadmap (0% progress)");
  }

  const activeCount = (data || []).filter((p) => !p.archived).length;
  const archivedCount = (data || []).filter((p) => p.archived).length;
  const visiblePaths = (data || []).filter(
    (p) => Boolean(p.archived) === showArchived,
  );

  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <h1>Learning Paths</h1>
          <p>
            Sequence courses with prerequisites, milestones, and target
            deadlines.
          </p>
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

      <div className="row wrap">
        <select
          style={{ maxWidth: 380 }}
          value={selected}
          aria-label="Roadmap template"
          onChange={(e) => setSelected(Number(e.target.value))}
        >
          {[...new Set(templates.map((t) => t.category || "General"))].map((cat) => (
            <optgroup label={cat} key={cat}>
              {templates.map((t, i) =>
                (t.category || "General") === cat ? (
                  <option value={i} key={t.title}>
                    {t.title}
                  </option>
                ) : null,
              )}
            </optgroup>
          ))}
        </select>
        <Button
          variant="secondary"
          onClick={() => preview(templates[selected])}
        >
          Customize template
        </Button>
        <small>Customizable outlines only. Attach your own courses.</small>
      </div>
      {template && (
        <PathForm template={template} close={() => preview(undefined)} />
      )}
      {data && (activeCount > 0 || archivedCount > 0) && (
        <div className="row wrap">
          <Button
            variant={!showArchived ? "secondary" : "ghost"}
            onClick={() => setShowArchived(false)}
          >
            Active ({activeCount})
          </Button>
          <Button
            variant={showArchived ? "secondary" : "ghost"}
            onClick={() => setShowArchived(true)}
          >
            Archived ({archivedCount})
          </Button>
        </div>
      )}

      {!data || !courses.data ? (
        <ListPageSkeleton kind="paths" section error={error || courses.error} />
      ) : !data.length ? (
        <div className="card stack">
          <h2>No learning paths yet</h2>
          <p>
            Build a custom roadmap from your courses, or load the optional
            13-course Python Backend Engineer template (starts at 0% progress).
          </p>
          <div className="row wrap">
            <Button onClick={() => set(null)}>Create custom path</Button>
            <Button
              variant="secondary"
              disabled={creatingTpl}
              onClick={() => void addTemplate()}
            >
              Use Python Backend template
            </Button>
          </div>
        </div>
      ) : !visiblePaths.length ? (
        <div className="card stack">
          <h2>{showArchived ? "No archived paths" : "No active paths"}</h2>
          <p>
            {showArchived
              ? "Archived learning paths can be restored here at any time."
              : "All of your learning paths are currently archived."}
          </p>
        </div>
      ) : (
        visiblePaths.map((p) => {
          const items = p.courses.flatMap(
            (id) => courses.data?.filter((c) => c.id === id) || [],
          );
          const missingCount = courses.data
            ? p.courses.filter((id) => !courses.data?.some((c) => c.id === id))
                .length
            : 0;
          const hasCycle = hasPrerequisiteCycle(p.entries);
          const entryMap = new Map(
            (p.entries || []).map((e) => [e.course_id, e]),
          );
          const sum = (k: "done" | "total" | "remaining") =>
            items.reduce((n, c) => n + c[k], 0);
          return (
            <SpotlightCard className="card stack" key={p.id}>
              <div className="row wrap">
                <div className="grow">
                  <h2>
                    {p.title}
                    {p.archived ? " (Archived)" : ""}
                  </h2>
                  {p.description && <p className="text-sm">{p.description}</p>}
                </div>
                <Icon title="Edit path" onClick={() => set(p)}>
                  <Pencil />
                </Icon>
                <ActionMenu
                  label={"Actions for path " + p.title}
                  items={[
                    {
                      label: "Edit path",
                      icon: <Pencil />,
                      onSelect: () => set(p),
                    },
                    {
                      label: "Duplicate path",
                      icon: <Copy />,
                      onSelect: async () => {
                        const dup = await save<Path>(
                          "paths/" + p.id + "/duplicate",
                          {},
                        );
                        if (dup) toast.success(`Duplicated “${p.title}”`);
                      },
                    },
                    {
                      label: p.archived ? "Restore path" : "Archive path",
                      icon: p.archived ? <ArchiveRestore /> : <Archive />,
                      separatorBefore: true,
                      onSelect: async () => {
                        if (
                          await save(
                            "paths/" + p.id,
                            { archived: !p.archived },
                            "PATCH",
                          )
                        ) {
                          toast.success(
                            p.archived
                              ? "Learning path restored"
                              : "Learning path archived",
                          );
                        }
                      },
                    },
                    {
                      label: "Delete path",
                      icon: <Trash2 />,
                      destructive: true,
                      separatorBefore: true,
                      onSelect: async () => {
                        await remove("paths/" + p.id, p.title, {
                          title: "Delete learning path permanently?",
                          description:
                            "Permanently removes this learning path roadmap only. Your courses, lessons, progress, and notes are NOT deleted. Archive the path instead if you want to restore it later.",
                          confirmLabel: "Delete permanently",
                        });
                      },
                    },
                  ]}
                />
              </div>
              <p className="text-sm tabular">
                {items.length} courses
                {missingCount > 0
                  ? ` (${missingCount} missing/removed)`
                  : ""} · {mins(sum("remaining"))} estimated remaining
                {p.deadline ? " · Due " + p.deadline : ""}
              </p>
              <Meter done={sum("done")} total={sum("total")} />
              {p.prerequisites && (
                <small>Prerequisites · {p.prerequisites}</small>
              )}
              {hasCycle && (
                <div className="card text-xs text-[var(--amber)]" role="alert">
                  Circular prerequisite detected in this path. Open Edit path to
                  remove the cycle so the recommended study order is valid.
                </div>
              )}

              {p.milestones_list?.some((m) => m.topic) && (
                <div className="stage-list">
                  <Meter
                    done={p.milestones_list.filter((m) => m.done).length}
                    total={p.milestones_list.length}
                  />
                  {p.milestones_list.map((m, i, all) => {
                    const attached = courses.data?.find(
                      (c) => c.id === m.course_id,
                    );
                    const state = m.done
                      ? "Completed"
                      : all.findIndex((x) => !x.done) === i
                        ? "Current"
                        : "Upcoming";
                    return (
                      <div className="stage" key={m.id} data-state={state}>
                        <small>
                          {state}
                          {i > 0 &&
                            " · After " +
                              (all[i - 1].topic || all[i - 1].title)}
                          {m.deadline && " · Target " + m.deadline}
                        </small>
                        <h3>{m.topic || m.title}</h3>
                        <p>{m.objective}</p>
                        {attached ? (
                          <Link className="link" to={"/courses/" + attached.id}>
                            {attached.title} · {attached.done}/{attached.total}{" "}
                            lessons
                          </Link>
                        ) : m.course_id ? (
                          <small>Attached course missing or archived</small>
                        ) : null}
                        <label className="row">
                          <input
                            type="checkbox"
                            checked={m.done}
                            onChange={() =>
                              void save(
                                "paths/" + p.id,
                                {
                                  milestones_list: all.map((x) =>
                                    x.id === m.id ? { ...x, done: !x.done } : x,
                                  ),
                                },
                                "PATCH",
                              )
                            }
                          />
                          {m.title}
                        </label>
                      </div>
                    );
                  })}
                </div>
              )}
              {map ? (
                <div className="roadmap-grid">
                  {items.map((c, i) => {
                    const meta = entryMap.get(c.id);
                    const pct = Math.round((100 * c.done) / (c.total || 1));
                    const isComplete = c.total > 0 && c.done >= c.total;
                    const firstIncomplete = items.findIndex(
                      (x) => !(x.total > 0 && x.done >= x.total),
                    );
                    const isCurrent = !isComplete && i === firstIncomplete;
                    const stageLabel = isComplete
                      ? "Completed"
                      : isCurrent
                        ? "Current"
                        : "Upcoming";
                    const prereqNames = (meta?.prerequisites || [])
                      .map(
                        (pid) => courses.data?.find((x) => x.id === pid)?.title,
                      )
                      .filter(Boolean);
                    return (
                      <Link
                        key={c.id}
                        to={"/courses/" + c.id}
                        className={
                          "roadmap-node" +
                          (isComplete ? " done" : isCurrent ? " current" : "")
                        }
                      >
                        <div className="row">
                          <small className="tabular font-medium">
                            {String(i + 1).padStart(2, "0")}
                          </small>
                          <small className="roadmap-stage-label">
                            {stageLabel}
                          </small>
                          <span className="grow" />
                          <small>
                            {meta && !meta.required ? "Optional" : "Required"}
                          </small>
                        </div>
                        <div className="text-sm font-medium">{c.title}</div>
                        {c.deadline && <small>Target {c.deadline}</small>}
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

              {!!p.milestones_list?.length &&
                !p.milestones_list.some((m) => m.topic) && (
                  <div className="stack">
                    <small className="font-medium">Milestones</small>
                    <div>
                      {p.milestones_list.map((m) => (
                        <label className="row line text-sm" key={m.id}>
                          <input
                            type="checkbox"
                            checked={m.done}
                            onChange={() => {
                              const updated = (p.milestones_list || []).map(
                                (x) =>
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
            </SpotlightCard>
          );
        })
      )}
      {edit !== undefined && (
        <PathForm path={edit || undefined} close={() => set(undefined)} />
      )}
    </>
  );
}
