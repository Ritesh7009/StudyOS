import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { toast } from "sonner";
import { Modal, values } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { close, useDialog } from "../../stores/dialog";
import { save, remove, download, api } from "../../services/api";
import type { Course } from "../../types";

export const levels = ["Beginner", "Intermediate", "Advanced", "Mixed"];
export const kinds = [
  "YouTube",
  "External video",
  "Text",
  "Article",
  "Documentation",
  "GitHub",
  "PDF",
  "Coding exercise",
  "Assignment",
  "Quiz",
  "Project milestone",
  "External",
];

export function CourseForm() {
  const { course: c } = useDialog((s) => s.ctx),
    nav = useNavigate(),
    [busy, set] = useState(false);
  const path = "courses/" + c?.id;
  function go(out?: Course) {
    if (out) {
      close();
      nav("/courses/" + out.id + "/build");
    }
  }
  return (
    <Modal title={c ? "Course settings" : "Create course"} close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          set(true);
          const out = await save<Course>(
            c ? path : "courses",
            {
              ...d,
              deadline: d.deadline || null,
              archived: d.archived === "on",
            },
            c ? "PATCH" : "POST",
          );
          set(false);
          if (c && out) close();
          else go(out);
        }}
      >
        <label>
          Course title
          <input
            name="title"
            defaultValue={c?.title}
            required
            placeholder="e.g. Python Fundamentals"
          />
        </label>
        <label>
          Description
          <textarea name="description" defaultValue={c?.description} />
        </label>
        <div className="pair">
          <label>
            Difficulty
            <select name="difficulty" defaultValue={c?.difficulty}>
              {levels.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            Category
            <input name="category" defaultValue={c?.category} />
          </label>
        </div>
        <fieldset className="stack">
          <legend>Cover</legend>
          <div className="grid grid-cols-4 gap-2">
            {["Alpine", "Forest", "Dusk", "Slate"].map((t) => (
              <label key={t} className={"cover " + t}>
                <input
                  type="radio"
                  name="cover"
                  value={t}
                  defaultChecked={(c?.cover || "Alpine") === t}
                />
                {t}
              </label>
            ))}
          </div>
        </fieldset>
        <details>
          <summary>Objectives, tags & deadline</summary>
          <div className="stack mt-3">
            {(["objectives", "prerequisites", "tags", "deadline"] as const).map(
              (t) => (
                <label key={t} className="capitalize">
                  {t}
                  <input
                    name={t}
                    defaultValue={c?.[t] || ""}
                    type={t === "deadline" ? "date" : "text"}
                  />
                </label>
              ),
            )}
          </div>
        </details>
        {c && (
          <label className="row">
            <input
              type="checkbox"
              name="archived"
              defaultChecked={c.archived}
            />
            Archived
          </label>
        )}
        <Button disabled={busy}>{c ? "Save changes" : "Create course"}</Button>
      </form>
      {c && (
        <div className="row wrap">
          <Button
            variant="secondary"
            onClick={async () =>
              go(await save<Course>(path + "/duplicate", {}))
            }
          >
            Duplicate
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                download(c.title + ".json", await api(path + "/export"));
              } catch (e) {
                toast.error(String(e));
              }
            }}
          >
            Export JSON
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              if (confirm("Reset all lesson progress in this course?")) {
                if (await save(path + "/reset")) close();
              }
            }}
          >
            Reset progress
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (await remove(path, c.title)) {
                close();
                nav("/courses");
              }
            }}
          >
            Delete
          </Button>
        </div>
      )}
    </Modal>
  );
}

export function ModuleForm() {
  const { course: c, module: m } = useDialog((s) => s.ctx);
  return (
    <Modal title={m ? "Rename module" : "New module"} close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await save(
              m ? "modules/" + m.id : "courses/" + c!.id + "/modules",
              values(e.currentTarget),
              m ? "PATCH" : "POST",
            )
          )
            close();
        }}
      >
        <label>
          Module title
          <input required name="title" defaultValue={m?.title} />
        </label>
        <Button>Save module</Button>
      </form>
    </Modal>
  );
}

export function LessonForm() {
  const { module: m, lesson: l, kind } = useDialog((s) => s.ctx),
    [type, set] = useState(l?.kind || kind || "Text");
  const urlOptional = [
    "Text",
    "Coding exercise",
    "Assignment",
    "Quiz",
    "Project milestone",
  ].includes(type);
  return (
    <Modal title={l ? "Lesson properties" : "New lesson"} close={close}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          if (l?.original && d.title === l.original) d.title = "";
          if (
            await save(
              l ? "lessons/" + l.id : "modules/" + m!.id + "/lessons",
              {
                ...d,
                required: !!d.required,
                creator:
                  l?.original && l.creator === d.creator ? "" : d.creator,
                duration:
                  l?.original && Number(d.duration) === l.duration
                    ? 0
                    : Number(d.duration || 0),
                start: Number(d.start || 0),
                end: Number(d.end || 0),
              },
              l ? "PATCH" : "POST",
            )
          )
            close();
        }}
      >
        <label>
          Lesson type
          <select
            name="kind"
            value={type}
            onChange={(e) => set(e.target.value)}
          >
            {kinds.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Lesson title
          <input name="title" required defaultValue={l?.title} />
        </label>
        {l?.original && <small>Original YouTube title · {l.original}</small>}
        {!urlOptional && (
          <label>
            Source URL
            <input type="url" required name="url" defaultValue={l?.url} />
          </label>
        )}
        {type === "PDF" && (
          <small>
            PDFs are linked by external URL rather than uploaded to server storage.
          </small>
        )}
        <label>
          Content or description (Markdown supported)
          <textarea name="description" rows={4} defaultValue={l?.description} />
        </label>
        <label>
          Duration in seconds
          <input
            type="number"
            min="0"
            name="duration"
            defaultValue={l?.duration || ""}
          />
        </label>
        {(type === "YouTube" || type === "External video") && (
          <>
            <label>
              Creator
              <input name="creator" defaultValue={l?.creator} />
            </label>
            {type === "YouTube" && (
              <div className="pair">
                {(["start", "end"] as const).map((k) => (
                  <label key={k}>
                    {k} (seconds)
                    <input
                      name={k}
                      type="number"
                      min="0"
                      defaultValue={l?.[k] || ""}
                    />
                  </label>
                ))}
              </div>
            )}
          </>
        )}
        <label>
          Learning objectives
          <input name="objectives" defaultValue={l?.objectives} />
        </label>
        <label>
          Difficulty
          <select name="difficulty" defaultValue={l?.difficulty}>
            <option value="">Same as course</option>
            {levels.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="row">
          <input
            type="checkbox"
            defaultChecked={l?.required ?? true}
            name="required"
          />
          Required for completion
        </label>
        <Button>Save lesson</Button>
      </form>
    </Modal>
  );
}
