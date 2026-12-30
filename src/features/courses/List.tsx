import { CoursesSkeleton } from "../../components/ui/Skeletons";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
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
  LayoutGrid,
  List as ListIcon,
} from "lucide-react";
import { toast } from "sonner";
import type { Summary, Course } from "../../types";
import { Button } from "../../components/ui/button";
import { mins } from "../../components/ui/common";
import ActionMenu from "../../components/ui/ActionMenu";
import { SpotlightCard } from "../../components/ui/effects";
import { SPRING_SNAPPY } from "../../components/ui/Motion";
import { ScrollRevealItem } from "../../components/ui/skiper";
import { ContinuousPagination, LabeledProgressBar } from "../../components/ui/flagship";
import { api, download, save, useAuth, useData } from "../../services/api";
import { confirmDeleteCourse } from "../../services/actions";
import { open } from "../../stores/dialog";
import useDebounce from "../../hooks/useDebounce";
import { clampProgressPercent, formatProgressPercent, pluralize } from "../../lib/format";
import { getSubjectAccent } from "../../lib/subjectColors";
import { levels } from "./Forms";

export function Meter({ done, total }: { done: number; total: number }) {
  const n = clampProgressPercent(done, total);
  const label = formatProgressPercent(done, total);
  return (
    <LabeledProgressBar
      value={n}
      max={100}
      displayValue={label}
      ariaLabel="Course completion"
      compact
    />
  );
}

function courseMenuItems(c: Summary, nav: ReturnType<typeof useNavigate>) {
  return [
    {
      label: c.accessed ? "Resume learning" : "Start learning",
      icon: <Play />,
      disabled: c.count === 0,
      onSelect: () =>
        nav("/courses/" + c.id + "/learn/" + (c.lastLessonId || "current")),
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
        const dup = await save<Course>("courses/" + c.id + "/duplicate", {});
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
        if (await save("courses/" + c.id, { archived: !c.archived }, "PATCH")) {
          toast.success(c.archived ? "Course and linked schedule restored" : "Course archived. Open tasks and routines paused.");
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
  ];
}

function courseMonogram(title: string): string {
  const words = title
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!words.length) return "C";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

export function CourseCover({
  course,
  className = "",
}: {
  course: Course;
  className?: string;
}) {
  const url = course.usePlaylistCover && course.playlistThumbnail;
  const [failed, setFailed] = useState("");
  const showThumbnail = !!(url && url !== failed && /^https:\/\/i\.ytimg\.com\//.test(url));
  const subject = getSubjectAccent(course.title, course.category);
  return (
    <div
      className={[
        "cover",
        "currio-course-cover",
        course.cover,
        showThumbnail ? "has-thumb" : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      data-subject={subject.key}
      style={{
        ["--subject-color" as string]: subject.cssVar,
        background: showThumbnail ? undefined : subject.gradient,
      }}
      aria-hidden="true"
    >
      {showThumbnail ? (
        <img
          src={url || undefined}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          alt=""
          onLoad={(e) => {
            const img = e.currentTarget;
            // YouTube returns a 120x90 grey placeholder when a thumbnail is missing
            if (img.naturalWidth > 0 && img.naturalWidth <= 120) {
              setFailed(url || "");
            }
          }}
          onError={() => setFailed(url || "")}
        />
      ) : (
        <span className="cover-monogram">
          <i className="cover-subject-dot" aria-hidden="true" />
          <span>{courseMonogram(course.title)}</span>
          {course.difficulty && <small>{course.difficulty}</small>}
        </span>
      )}
    </div>
  );
}

function metadata(c: Summary) {
  return [
    c.difficulty,
    c.moduleCount != null && pluralize(c.moduleCount, "module"),
    pluralize(c.count, "lesson"),
    c.remaining
      ? mins(c.remaining) + " left"
      : c.total && c.done === c.total
        ? "Complete"
        : "",
    c.accessed &&
      "Last studied " +
        new Date(c.accessed).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function Courses({
  items,
  view = "list",
}: {
  items: Summary[];
  view?: "list" | "grid";
}) {
  const nav = useNavigate();

  if (view === "grid") {
    return (
      <div className="course-grid">
        {items.map((c, idx) => (
          <ScrollRevealItem key={c.id} index={idx} className="min-w-0">
          <SpotlightCard as="article" className="course-card h-full">
            <Link
              to={"/courses/" + c.id}
              aria-label={"View " + c.title}
              className="block"
            >
              <CourseCover course={c} className="course-card-cover" />
            </Link>
            <div className="course-card-body">
              <Link to={"/courses/" + c.id} className="block">
                <h3 className="line-clamp-2">
                  {c.title}
                  {c.archived ? " (Archived)" : ""}
                </h3>
              </Link>
              <small className="tabular">{metadata(c)}</small>
              <div className="mt-auto pt-1">
                <Meter done={c.done} total={c.total} />
              </div>
            </div>
            <div className="course-card-foot">
              <Button
                variant="secondary"
                className="!min-h-[30px] !py-1 !px-2.5 !text-xs"
                disabled={c.count === 0}
                onClick={() =>
                  nav(
                    "/courses/" +
                      c.id +
                      "/learn/" +
                      (c.lastLessonId || "current"),
                  )
                }
              >
                <Play className="w-3.5 h-3.5" />
                {c.accessed ? "Continue" : "Start"}
              </Button>
              <ActionMenu
                label={"Actions for " + c.title}
                items={courseMenuItems(c, nav)}
              />
            </div>
          </SpotlightCard>
          </ScrollRevealItem>
        ))}
      </div>
    );
  }

  return (
    <div className="lines">
      {items.map((c) => (
        <div key={c.id} className="course-row line">
          <Link
            to={"/courses/" + c.id}
            className="row interactive min-w-0 py-1"
          >
            <CourseCover course={c} />
            <div className="grow min-w-0">
              <h3 className="truncate">
                {c.title}
                {c.archived ? " (Archived)" : ""}
              </h3>
              <small className="tabular">{metadata(c)}</small>
              <Meter done={c.done} total={c.total} />
            </div>
            <ChevronRight className="shrink-0 muted" />
          </Link>
          {c.count > 0 && (
            <Button variant="ghost" className="course-quick" asChild>
              <Link
                to={
                  "/courses/" + c.id + "/learn/" + (c.lastLessonId || "current")
                }
              >
                <Play />
                {c.accessed ? "Continue" : "Start"}
              </Link>
            </Button>
          )}
          <ActionMenu
            label={"Actions for " + c.title}
            items={courseMenuItems(c, nav)}
          />
        </div>
      ))}
    </div>
  );
}

const VIEW_KEY = "currio:courses-view";

const STATUS_OPTIONS = [
  { value: "", label: "All active" },
  { value: "new", label: "Not started" },
  { value: "started", label: "In progress" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
] as const;

const SORT_OPTIONS = [
  { value: "recent", label: "Recent" },
  { value: "name", label: "Name (A–Z)" },
  { value: "date", label: "Newest" },
  { value: "progress", label: "Progress" },
] as const;

export default function List() {
  const userId = useAuth((s) => s.user?.id || "anon");
  const filterKey = `studyos:courses-filters:${userId}`;
  const loadSaved = () => {
    try {
      return JSON.parse(sessionStorage.getItem(filterKey) || "{}") as Record<
        string,
        string
      >;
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
    [view, setView] = useState<"grid" | "list">(() => {
      try {
        return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid";
      } catch {
        return "list";
      }
    }),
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

  function switchView(next: "grid" | "list") {
    setView(next);
    try {
      localStorage.setItem(VIEW_KEY, next);
    } catch {
      // ignore storage errors
    }
  }

  const hasFilters = Boolean(
    q.trim() || category.trim() || difficulty || status,
  );
  function clearFilters() {
    set("");
    cat("");
    level("");
    filter("");
    go(0);
  }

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
        limit: "26",
        modules: "true",
      }),
  );

  useEffect(() => {
    if (page > 0 && data?.length === 0) go(page - 1);
  }, [page, data]);

  const [importing, setImporting] = useState(false);

  return (
    <>
      <div className="row wrap">
        <div className="grow">
          <h1>My Courses</h1>
        </div>
        <input
          id="currio-course-json-input"
          type="file"
          className="sr-only"
          accept=".json"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (file.size > 2000000)
              return void toast.error("Maximum size is 2 MB");
            setImporting(true);
            try {
              const c = await save<Course>(
                "courses/import",
                JSON.parse(await file.text()),
              );
              if (c) nav("/courses/" + c.id);
            } catch {
              toast.error("Invalid JSON");
            } finally {
              setImporting(false);
            }
          }}
        />
        <Button variant="secondary" onClick={() => open("playlist")}>
          <ListVideo />
          Import playlist
        </Button>
        <ActionMenu
          label={importing ? "Importing course…" : "More import options"}
          items={[
            {
              label: "Import playlist URL",
              icon: <ListVideo />,
              onSelect: () => open("playlist"),
            },
            {
              label: "Import JSON backup",
              icon: <Upload />,
              onSelect: () =>
                document.getElementById("currio-course-json-input")?.click(),
            },
          ]}
        />
        <Button onClick={() => open("course")}>
          <Plus />
          New course
        </Button>
      </div>

      <div className="library-tools row wrap !gap-3 items-stretch">
        <div className="filters grow" onChange={() => go(0)}>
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
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => filter(e.target.value)}
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Difficulty"
            value={difficulty}
            onChange={(e) => level(e.target.value)}
          >
            <option value="">All levels</option>
            {levels.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Sort"
            value={sort}
            onChange={(e) => by(e.target.value)}
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          {hasFilters && (
            <Button variant="ghost" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </div>

        <div
          className="currio-seg currio-seg-icon self-center shrink-0"
          role="group"
          aria-label="Course view mode"
        >
          <button
            type="button"
            className="currio-seg-btn"
            aria-label="Grid view"
            title="Grid view"
            aria-pressed={view === "grid"}
            onClick={() => switchView("grid")}
          >
            {view === "grid" && (
              <motion.span
                layoutId="courses-view-pill"
                className="currio-seg-thumb"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="currio-seg-label">
              <LayoutGrid className="w-4 h-4" />
            </span>
          </button>
          <button
            type="button"
            className="currio-seg-btn"
            aria-label="List view"
            title="List view"
            aria-pressed={view === "list"}
            onClick={() => switchView("list")}
          >
            {view === "list" && (
              <motion.span
                layoutId="courses-view-pill"
                className="currio-seg-thumb"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="currio-seg-label">
              <ListIcon className="w-4 h-4" />
            </span>
          </button>
        </div>
      </div>

      {!data ? (
        <CoursesSkeleton error={error} />
      ) : data.length ? (
        <Courses items={data.slice(0, 25)} view={view} />
      ) : (
        <div className="card stack">
          <h2>{hasFilters ? "No matching courses" : "No courses yet"}</h2>
          <p className="text-sm">
            {hasFilters
              ? "No courses match your current search or filters. Clear them to see your full library."
              : "Create a course from scratch, import a YouTube playlist, or import a JSON backup."}
          </p>
          <div className="row wrap">
            {hasFilters && (
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            )}
          </div>
        </div>
      )}
      <ContinuousPagination
        page={page}
        hasNext={Boolean(data && data.length > 25)}
        onPageChange={(next) => go(next)}
      />
    </>
  );
}
