import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Upload,
  ChevronRight,
  ListVideo,
  Play,
  Pencil,
  Copy,
  Archive,
  ArchiveRestore,
  Download,
  Trash2,
  FolderOpen,
} from "lucide-react";
import { toast } from "sonner";
import type { Summary, Course } from "../../types";
import { Button } from "../../components/ui/button";
import { Loading, mins } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { api, download, save, useAuth, useData } from "../../services/api";
import { confirmDeleteCourse } from "../../services/actions";
import { open } from "../../stores/dialog";
import useDebounce from "../../hooks/useDebounce";
import { levels } from "./Forms";

export function Meter({ done, total }: { done: number; total: number }) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeDone = Math.max(0, Math.min(safeTotal || 0, Number(done) || 0));
  const raw = safeTotal > 0 ? Math.round((100 * safeDone) / safeTotal) : 0;
  const n = Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
  return (
    <div className="row">
      <progress aria-label="Course completion" value={n} max="100" />
      <small className="tabular">{n}%</small>
    </div>
  );
}

export function Courses({ items }: { items: Summary[] }) {
  const nav = useNavigate();
  return (
    <div className="lines">
      {items.map((c) => (
        <div key={c.id} className="course-row line">
          <Link to={"/courses/" + c.id} className="row interactive min-w-0 py-1">
            <div className={"cover " + c.cover} />
            <div className="grow min-w-0">
              <h3 className="truncate">
                {c.title}
                {c.archived ? " (Archived)" : ""}
              </h3>
              <small className="tabular">
                {c.done} / {c.total} required lessons · {mins(c.duration)}{" "}
                estimated
                {c.accessed
                  ? " · " + new Date(c.accessed).toLocaleDateString()
                  : ""}
              </small>
              <Meter done={c.done} total={c.total} />
            </div>
            <ChevronRight className="shrink-0" />
          </Link>
          <ActionMenu
            label={"Actions for " + c.title}
            items={[
              {
                label: c.accessed ? "Resume learning" : "Start learning",
                icon: <Play />,
                disabled: c.count === 0,
                onSelect: () => nav("/courses/" + c.id + "/learn/current"),
              },
              {
                label: "Edit curriculum",
                icon: <FolderOpen />,
                onSelect: () => nav("/courses/" + c.id + "/build"),
              },
              {
                label: "Edit / rename",
                icon: <Pencil />,
                onSelect: () => open("course", { course: { ...c, modules: [] } }),
              },
              {
                label: "Duplicate",
                icon: <Copy />,
                onSelect: async () => {
                  const dup = await save<Course>(
                    "courses/" + c.id + "/duplicate",
                    {},
                  );
                  if (dup) {
                    toast.success(`Duplicated “${c.title}”`);
                    nav("/courses/" + dup.id + "/build");
                  }
                },
              },
              {
                label: c.archived ? "Restore course" : "Archive course",
                icon: c.archived ? <ArchiveRestore /> : <Archive />,
                separatorBefore: true,
                onSelect: async () => {
                  if (
                    await save(
                      "courses/" + c.id,
                      { archived: !c.archived },
                      "PATCH",
                    )
                  ) {
                    toast.success(
                      c.archived ? "Course restored" : "Course archived",
                    );
                  }
                },
              },
              {
                label: "Export JSON",
                icon: <Download />,
                onSelect: async () => {
                  try {
                    download(c.title + ".json", await api("courses/" + c.id + "/export"));
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Export failed.");
                  }
                },
              },
              {
                label: "Delete course",
                icon: <Trash2 />,
                destructive: true,
                separatorBefore: true,
                onSelect: async () => {
                  await confirmDeleteCourse(c);
                },
              },
            ]}
          />
        </div>
      ))}
    </div>
  );
}
export default function List() {
  const userId = useAuth((s) => s.user?.id || "anon");
  const filterKey = `studyos:courses-filters:${userId}`;
  const loadSaved = () => {
    try {
      return JSON.parse(sessionStorage.getItem(filterKey) || "{}") as Record<string, string>;
    } catch {
      return {};
    }
  };
  const saved = useState(loadSaved)[0];
  const [q, set] = useState(saved.q || ""),
    [category, cat] = useState(saved.category || ""),
    [sort, by] = useState(saved.sort || "recent"),
    [difficulty, level] = useState(saved.difficulty || ""),
    [status, filter] = useState(saved.status || ""),
    [page, go] = useState(0),
    nav = useNavigate();
  useEffect(() => {
    try {
      sessionStorage.setItem(
        filterKey,
        JSON.stringify({ q, category, sort, difficulty, status }),
      );
    } catch {
      // ignore storage quota failures
    }
  }, [filterKey, q, category, sort, difficulty, status]);
  const { data, error } = useData<Summary[]>(
    "courses?" +
      new URLSearchParams({
        q: useDebounce(q),
        category: useDebounce(category),
        sort,
        difficulty,
        status,
        archived: String(status === "archived"),
        offset: String(page * 25),
        limit: "25",
      }),
  );
  return (
    <>
      <div className="row wrap">
        <h1 className="grow">My Courses</h1>
        <label className="btn secondary row cursor-pointer">
          <Upload />
          Import JSON
          <input
            type="file"
            className="sr-only"
            accept=".json"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (file.size > 2000000)
                return void toast.error("Maximum size is 2 MB");
              try {
                const c = await save<Course>(
                  "courses/import",
                  JSON.parse(await file.text()),
                );
                if (c) nav("/courses/" + c.id);
              } catch {
                toast.error("Invalid JSON");
              }
            }}
          />
        </label>
        <Button variant="secondary" onClick={() => open("playlist")}>
          <ListVideo />
          Import playlist
        </Button>
        <Button onClick={() => open("course")}>
          <Plus />
          New course
        </Button>
      </div>
      <div className="filters" onChange={() => go(0)}>
        <input
          placeholder="Search courses"
          aria-label="Search courses"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <input
          placeholder="Category"
          aria-label="Category"
          value={category}
          onChange={(e) => cat(e.target.value)}
        />
        <select aria-label="Status" value={status} onChange={(e) => filter(e.target.value)}>
          <option value="">All active</option>
          {["new", "started", "completed", "archived"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Difficulty" value={difficulty} onChange={(e) => level(e.target.value)}>
          <option value="">All levels</option>
          {levels.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => by(e.target.value)}>
          {["recent", "name", "date", "progress"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : data.length ? (
        <Courses items={data} />
      ) : (
        <p>No matching courses. Create a course or change your filters.</p>
      )}
      <div className="row">
        {page > 0 && <Button onClick={() => go(page - 1)}>Previous</Button>}
        {data?.length === 25 && (
          <Button onClick={() => go(page + 1)}>Next</Button>
        )}
      </div>
    </>
  );
}
