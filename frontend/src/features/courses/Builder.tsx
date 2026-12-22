import { useEffect, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  GripVertical,
  Trash2,
  Pencil,
  Plus,
  ChevronDown,
  ArrowUp,
  ArrowDown,
  Settings,
  Undo2,
  Redo2,
  FileText,
  ListVideo,
  Link2,
  Video,
  CheckCircle2,
  PlayCircle,
} from "lucide-react";
import { Button } from "../../components/ui/button";
import { Icon, Loading, time } from "../../components/ui/common";
import { useData, save, remove } from "../../services/api";
import { open } from "../../stores/dialog";
import { latest, progress, type Full, type Module } from "../../types";
import { Meter } from "./List";
type Order = Record<string, string[]>;
function Sort({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  return (
    <div
      ref={setNodeRef}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
        zIndex: isDragging ? 2 : undefined,
      }}
      className="sort"
    >
      <button
        className="handle"
        {...attributes}
        {...listeners}
        aria-label={"Drag " + label}
      >
        <GripVertical />
      </button>
      {children}
    </div>
  );
}
export default function Builder({ preview = false }: { preview?: boolean }) {
  const { id } = useParams(),
    { data, error } = useData<Full>("courses/" + id);
  if (!data) return <Loading error={error} />;
  return <Editor key={id + String(preview)} c={data} preview={preview} />;
}
function Editor({ c, preview }: { c: Full; preview: boolean }) {
  const [past, back] = useState<Order[]>([]),
    [future, next] = useState<Order[]>([]),
    [busy, set] = useState(false),
    [checked, select] = useState<string[]>([]),
    [fold, collapse] = useState<string[]>([]),
    [target, choose] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const path = "/courses/" + c.id,
    modules = c.modules,
    mid = modules.map((m) => m.id),
    lessons = modules.flatMap((m) => m.lessons),
    active = latest(c),
    dest = modules.find((m) => m.id === target) || modules[0];
  const membership = [...mid, ...lessons.map((l) => l.id)].sort().join();
  useEffect(() => {
    back([]);
    next([]);
    select([]);
  }, [membership]);
  const order: Order = Object.fromEntries(
    modules.map((m) => [m.id, m.lessons.map((l) => l.id)]),
  );
  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (busy) {
        e.preventDefault();
        e.returnValue = true;
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);
  async function commit(mods: Order, action = "save", del: string[] = []) {
    if (busy) return;
    set(true);
    if (
      await save(
        "courses/" + c.id + "/outline",
        { modules: mods, version: c.version, remove: del },
        "PUT",
      )
    ) {
      if (action === "undo") {
        back(past.slice(0, -1));
        next([...future, order]);
      } else if (action === "redo") {
        next(future.slice(0, -1));
        back([...past, order]);
      } else if (action !== "manual") {
        back(del.length ? [] : [...past.slice(-39), order]);
        next([]);
      }
      select([]);
    }
    set(false);
  }
  function move(ids: string[], to: string, index?: number, del = false) {
    const mods: Order = Object.fromEntries(
      mid.map((k) => [k, order[k].filter((i) => !ids.includes(i))]),
    );
    if (!del) mods[to].splice(index ?? mods[to].length, 0, ...ids);
    void commit(mods, "save", del ? ids : []);
  }
  function shift(i: number, j: number) {
    void commit(
      Object.fromEntries(arrayMove(mid, i, j).map((id) => [id, order[id]])),
    );
  }
  function drop({ active, over }: DragEndEvent) {
    if (!over || over.id === active.id) return;
    const a = String(active.id),
      b = String(over.id),
      m = modules.find((m) => m.id === b || order[m.id].includes(b));
    if (!m) return;
    if (mid.includes(a)) shift(mid.indexOf(a), mid.indexOf(m.id));
    else move([a], m.id, m.id === b ? undefined : order[m.id].indexOf(b));
  }
  function block(m: Module, i: number) {
    const hidden = fold.includes(m.id);
    const head = (
      <div className="row wrap grow">
        <button
          className="row grow text-left py-2"
          onClick={() =>
            collapse(hidden ? fold.filter((k) => k !== m.id) : [...fold, m.id])
          }
          aria-expanded={!hidden}
        >
          <ChevronDown className={hidden ? "-rotate-90" : ""} />
          <strong>{m.title}</strong>
          <small>{m.lessons.length}</small>
        </button>
        {!preview && (
          <div className="row !gap-0">
            <Icon
              title="Move module up"
              disabled={!i || busy}
              onClick={() => shift(i, i - 1)}
            >
              <ArrowUp />
            </Icon>
            <Icon
              title="Move module down"
              disabled={i === mid.length - 1 || busy}
              onClick={() => shift(i, i + 1)}
            >
              <ArrowDown />
            </Icon>
            <Icon
              title="Rename module"
              onClick={() => open("module", { course: c, module: m })}
            >
              <Pencil />
            </Icon>
            <Icon
              title="Delete module"
              onClick={() =>
                remove("modules/" + m.id, m.title + " and its lessons")
              }
            >
              <Trash2 />
            </Icon>
          </div>
        )}
      </div>
    );
    return (
      <div key={m.id} className="module">
        {preview ? (
          head
        ) : (
          <Sort id={m.id} label={m.title}>
            {head}
          </Sort>
        )}
        {!hidden && (
          <SortableContext
            items={order[m.id]}
            strategy={verticalListSortingStrategy}
          >
            {m.lessons.map((l, j) => {
              const title = (
                <Link className="row grow" to={path + "/learn/" + l.id}>
                  {l.progress?.completed ? (
                    <CheckCircle2 className="green" />
                  ) : l.kind === "YouTube" ? (
                    <PlayCircle />
                  ) : (
                    <FileText />
                  )}
                  <span>
                    {l.title}
                    {l.original && l.title !== l.original && (
                      <small className="block">Original · {l.original}</small>
                    )}
                  </span>
                  <span className="grow" />
                  <time>{l.duration ? time(l.duration) : l.kind}</time>
                </Link>
              );
              return (
                <div className="line" key={l.id}>
                  {preview ? (
                    title
                  ) : (
                    <Sort id={l.id} label={l.title}>
                      <input
                        aria-label={"Select " + l.title}
                        type="checkbox"
                        checked={checked.includes(l.id)}
                        onChange={(e) =>
                          select(
                            e.target.checked
                              ? [...checked, l.id]
                              : checked.filter((k) => k !== l.id),
                          )
                        }
                      />
                      {title}
                      <div className="row !gap-0">
                        <Icon
                          title="Move lesson up"
                          disabled={!j || busy}
                          onClick={() => move([l.id], m.id, j - 1)}
                        >
                          <ArrowUp />
                        </Icon>
                        <Icon
                          title="Move lesson down"
                          disabled={j === m.lessons.length - 1 || busy}
                          onClick={() => move([l.id], m.id, j + 1)}
                        >
                          <ArrowDown />
                        </Icon>
                        <Icon
                          title="Edit lesson"
                          onClick={() =>
                            open("lesson", { module: m, lesson: l })
                          }
                        >
                          <Pencil />
                        </Icon>
                      </div>
                    </Sort>
                  )}
                </div>
              );
            })}
            {!preview ? (
              <Button
                variant="ghost"
                onClick={() => open("lesson", { module: m })}
              >
                <Plus />
                Add lesson
              </Button>
            ) : (
              !m.lessons.length && <p className="line">No lessons yet</p>
            )}
          </SortableContext>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="row wrap">
        <h1 className="grow">{c.title}</h1>
        <Icon
          title="Course settings"
          onClick={() => open("course", { course: c })}
        >
          <Settings />
        </Icon>
        <Button variant="secondary" asChild>
          <Link to={path + (preview ? "/build" : "")}>
            {preview ? "Edit course" : "Preview course"}
          </Link>
        </Button>
        {preview && active && (
          <Button asChild>
            <Link to={path + "/learn/" + active.id}>
              {active.progress ? "Resume" : "Start learning"}
            </Link>
          </Button>
        )}
      </div>
      {preview ? (
        <div className="stack">
          {[
            c.description,
            c.objectives && "Objectives · " + c.objectives,
            c.prerequisites && "Prerequisites · " + c.prerequisites,
          ]
            .filter(Boolean)
            .map((s, i) => (
              <p key={i}>{s}</p>
            ))}
          <Meter {...progress(lessons)} />
        </div>
      ) : (
        <div className="row wrap">
          <Icon
            title="Undo order"
            disabled={!past.length || busy}
            onClick={() => commit(past.at(-1)!, "undo")}
          >
            <Undo2 />
          </Icon>
          <Icon
            title="Redo order"
            disabled={!future.length || busy}
            onClick={() => commit(future.at(-1)!, "redo")}
          >
            <Redo2 />
          </Icon>
          <small className="grow">{busy ? "Saving…" : "Saved"}</small>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => commit(order, "manual")}
          >
            Save
          </Button>
          <Button onClick={() => open("module", { course: c })}>
            <Plus />
            Add module
          </Button>
        </div>
      )}
      {checked.length > 0 && (
        <div className="row wrap">
          <span>{checked.length} selected</span>
          <select
            className="!w-auto max-w-full"
            aria-label="Move selected"
            value=""
            onChange={(e) => move(checked, e.target.value)}
          >
            <option value="" disabled>
              Move to…
            </option>
            {modules.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <Button
            variant="destructive"
            onClick={() =>
              confirm("Delete selected lessons?") && move(checked, "", 0, true)
            }
          >
            Delete selected
          </Button>
        </div>
      )}
      <div className={preview ? "" : "columns"}>
        <div className="stack">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={drop}
          >
            <SortableContext items={mid} strategy={verticalListSortingStrategy}>
              {modules.map(block)}
            </SortableContext>
          </DndContext>
          {!modules.length && (
            <div className="card stack">
              <h2>Start your outline</h2>
              <p>Add your first module or import a playlist.</p>
              <Button
                variant="secondary"
                onClick={() => open("module", { course: c })}
              >
                Create module
              </Button>
            </div>
          )}
        </div>
        {!preview && (
          <div className="card stack self-start">
            <h3>Add content</h3>
            {dest && (
              <select
                aria-label="Destination module"
                value={dest.id}
                onChange={(e) => choose(e.target.value)}
              >
                {modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="secondary"
              onClick={() => open("video", { course: c, module: dest })}
            >
              <Video />
              Add video
            </Button>
            <Button
              variant="secondary"
              onClick={() => open("playlist", { course: c, module: dest })}
            >
              <ListVideo />
              Import playlist
            </Button>
            {dest && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => open("lesson", { module: dest })}
                >
                  <FileText />
                  Text lesson
                </Button>
                <Button
                  variant="secondary"
                  onClick={() =>
                    open("lesson", { module: dest, kind: "Article" })
                  }
                >
                  <Link2 />
                  External resource
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}
