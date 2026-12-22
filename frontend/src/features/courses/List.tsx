import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Upload, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import type { Summary, Course } from "../../types";
import { Button } from "../../components/ui/button";
import { Loading, mins } from "../../components/ui/common";
import { save, useData } from "../../services/api";
import { open } from "../../stores/dialog";
import useDebounce from "../../hooks/useDebounce";
import { levels } from "./Forms";
export function Meter({ done, total }: { done: number; total: number }) {
  const n = Math.round((100 * done) / (total || 1));
  return (
    <div className="row">
      <progress aria-label="Course completion" value={n} max="100" />
      <small>{n}%</small>
    </div>
  );
}
export function Courses({ items }: { items: Summary[] }) {
  return (
    <div className="lines">
      {items.map((c) => (
        <Link
          key={c.id}
          to={"/courses/" + c.id}
          className="row interactive line"
        >
          <div className={"cover " + c.cover} />
          <div className="grow">
            <h3>{c.title}</h3>
            <small>
              {c.done} / {c.total} required lessons · {mins(c.duration)}{" "}
              estimated{" "}
              {c.accessed
                ? " · " + new Date(c.accessed).toLocaleDateString()
                : ""}
            </small>
            <Meter {...c} />
          </div>
          <ChevronRight />
        </Link>
      ))}
    </div>
  );
}
export default function List() {
  const [q, set] = useState(""),
    [category, cat] = useState(""),
    [sort, by] = useState("recent"),
    [difficulty, level] = useState(""),
    [status, filter] = useState(""),
    [page, go] = useState(0),
    nav = useNavigate();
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
          onChange={(e) => cat(e.target.value)}
        />
        <select aria-label="Status" onChange={(e) => filter(e.target.value)}>
          <option value="">All active</option>
          {["new", "started", "completed", "archived"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Difficulty" onChange={(e) => level(e.target.value)}>
          <option value="">All levels</option>
          {levels.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select aria-label="Sort" onChange={(e) => by(e.target.value)}>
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
