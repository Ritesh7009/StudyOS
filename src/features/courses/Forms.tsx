import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { toast } from "sonner";
import { Modal, values } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { close, useDialog } from "../../stores/dialog";
import { confirmDialog } from "../../stores/confirm";
import { validateSafeUrl } from "../../lib/validation";
import { save, remove, download, api } from "../../services/api";
import { confirmDeleteCourse } from "../../services/actions";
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
    [busy, set] = useState(false),
    [title, setTitle] = useState(c?.title || ""),
    [touched, setTouched] = useState(false);
  const path = "courses/" + c?.id;
  const titleError = !title.trim() ? "Course title is required." : "";
  function go(out?: Course) {
    if (out) {
      close();
      nav("/courses/" + out.id + "/build");
    }
  }
  return (
    <Modal
      title={c ? "Course settings" : "Create course"}
      close={close}
      lockClose={busy}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched(true);
          if (titleError) {
            e.currentTarget
              .querySelector<HTMLElement>('[aria-invalid="true"]')
              ?.focus();
            return;
          }
          const d = values(e.currentTarget);
          set(true);
          const out = await save<Course>(
            c ? path : "courses",
            {
              ...d,
              ...(c?.playlistThumbnail
                ? {
                    usePlaylistCover: d.cover === "Playlist",
                    cover: d.cover === "Playlist" ? c.cover : d.cover,
                  }
                : {}),
              title: title.trim(),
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
          <span>
            Course title{" "}
            <span aria-hidden="true" className="danger-text">
              *
            </span>
          </span>
          <input
            name="title"
            value={title}
            maxLength={200}
            aria-invalid={Boolean(touched && titleError)}
            onBlur={() => setTouched(true)}
            onChange={(e) => setTitle(e.target.value)}
            required
            placeholder="e.g. Python Fundamentals"
          />
          {touched && titleError && (
            <small role="alert" className="danger-text">
              {titleError}
            </small>
          )}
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
            {[
              ...(c?.playlistThumbnail ? ["Playlist"] : []),
              "Alpine",
              "Forest",
              "Dusk",
              "Slate",
            ].map((t) => (
              <label key={t} className={"cover " + t}>
                <input
                  type="radio"
                  name="cover"
                  value={t}
                  defaultChecked={
                    (c?.usePlaylistCover && c.playlistThumbnail
                      ? "Playlist"
                      : c?.cover || "Alpine") === t
                  }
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
        <Button disabled={busy || Boolean(titleError)}>
          {busy ? "Saving…" : c ? "Save changes" : "Create course"}
        </Button>
      </form>
      {c && (
        <div className="row wrap">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              set(true);
              const dup = await save<Course>(path + "/duplicate", {});
              set(false);
              go(dup);
            }}
          >
            Duplicate
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              try {
                download(c.title + ".json", await api(path + "/export"));
              } catch (e) {
                toast.error(e instanceof Error ? e.message : "Export failed.");
              }
            }}
          >
            Export JSON
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={async () => {
              await confirmDialog({
                title: "Reset course progress?",
                itemName: c.title,
                description:
                  "This clears completion status and resume positions for all lessons in this course. Your notes, bookmarks, and historical study sessions will be kept.",
                confirmLabel: "Reset progress",
                destructive: true,
                onConfirm: async () => {
                  const res = await save(path + "/reset");
                  if (res) {
                    toast.success("Course progress reset");
                    close();
                  }
                },
              });
            }}
          >
            Reset progress
          </Button>
          <Button
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              await confirmDeleteCourse(c, () => {
                close();
                nav("/courses");
              });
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
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState(m?.title || "");
  const [touched, setTouched] = useState(false);
  const titleError = !title.trim() ? "Module title is required." : "";
  return (
    <Modal
      title={m ? "Edit module" : "New module"}
      close={close}
      lockClose={busy}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched(true);
          if (titleError) {
            e.currentTarget
              .querySelector<HTMLElement>('[aria-invalid="true"]')
              ?.focus();
            return;
          }
          const d = values(e.currentTarget);
          setBusy(true);
          const endpoint = m
            ? c
              ? `courses/${c.id}/modules/${m.id}`
              : "modules/" + m.id
            : "courses/" + c!.id + "/modules";
          const ok = await save(
            endpoint,
            {
              title: title.trim(),
              description: (d.description || "").trim().slice(0, 2000),
            },
            m ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) {
            toast.success(m ? "Module updated" : "Module created");
            close();
          }
        }}
      >
        <label>
          <span>
            Module title{" "}
            <span aria-hidden="true" className="danger-text">
              *
            </span>
          </span>
          <input
            required
            name="title"
            value={title}
            maxLength={200}
            aria-invalid={Boolean(touched && titleError)}
            onBlur={() => setTouched(true)}
            onChange={(e) => setTitle(e.target.value)}
          />
          {touched && titleError && (
            <small role="alert" className="danger-text">
              {titleError}
            </small>
          )}
        </label>
        <label>
          Description (optional)
          <textarea
            name="description"
            rows={3}
            defaultValue={m?.description || ""}
            maxLength={2000}
            placeholder="Outline what learners will cover in this module."
          />
        </label>
        <Button disabled={busy || Boolean(titleError)}>
          {busy ? "Saving…" : "Save module"}
        </Button>
      </form>
    </Modal>
  );
}

export function LessonForm() {
  const { module: m, lesson: l, kind } = useDialog((s) => s.ctx),
    [type, set] = useState(l?.kind || kind || "Text"),
    [title, setTitle] = useState(l?.title || ""),
    [url, setUrl] = useState(l?.url || ""),
    [touched, setTouched] = useState<{ title?: boolean; url?: boolean }>({}),
    [busy, setBusy] = useState(false);
  const urlOptional = [
    "Text",
    "Coding exercise",
    "Assignment",
    "Quiz",
    "Project milestone",
  ].includes(type);
  const titleError = !title.trim() ? "Lesson title is required." : "";
  const urlCheck = validateSafeUrl(url, !urlOptional);
  const urlError = !urlCheck.ok ? urlCheck.error : "";
  const isValid = !titleError && urlCheck.ok;
  return (
    <Modal
      title={l ? "Lesson properties" : "New lesson"}
      close={close}
      lockClose={busy}
    >
      <form
        className="stack"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          setTouched({ title: true, url: true });
          if (!isValid || !urlCheck.ok) {
            e.currentTarget
              .querySelector<HTMLElement>('[aria-invalid="true"]')
              ?.focus();
            return;
          }
          const d = values(e.currentTarget);
          setBusy(true);
          const ok = await save(
            l ? "lessons/" + l.id : "modules/" + m!.id + "/lessons",
            {
              ...d,
              title: title.trim(),
              url: urlCheck.value,
              required: !!d.required,
              creator: d.creator || "",
              duration: Math.max(0, Number(d.duration || 0)),
              start: Math.max(0, Number(d.start || 0)),
              end: Math.max(0, Number(d.end || 0)),
            },
            l ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) close();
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
          <span>
            Lesson title{" "}
            <span aria-hidden="true" className="danger-text">
              *
            </span>
          </span>
          <input
            name="title"
            required
            maxLength={200}
            value={title}
            aria-invalid={Boolean(touched.title && titleError)}
            onBlur={() => setTouched((t) => ({ ...t, title: true }))}
            onChange={(e) => setTitle(e.target.value)}
          />
          {touched.title && titleError && (
            <small role="alert" className="danger-text">
              {titleError}
            </small>
          )}
        </label>
        {l?.original && <small>Original YouTube title · {l.original}</small>}
        {!urlOptional && (
          <label>
            <span>
              Source URL{" "}
              <span aria-hidden="true" className="danger-text">
                *
              </span>
            </span>
            <input
              type="url"
              required
              name="url"
              value={url}
              aria-invalid={Boolean(touched.url && urlError)}
              onBlur={() => setTouched((t) => ({ ...t, url: true }))}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
            />
            {touched.url && urlError && (
              <small role="alert" className="danger-text">
                {urlError}
              </small>
            )}
          </label>
        )}
        {type === "PDF" && (
          <small>
            PDFs are linked by external URL rather than uploaded to server
            storage.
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
        <div className="row wrap">
          <Button className="grow" disabled={busy || !isValid}>
            {busy ? "Saving…" : "Save lesson"}
          </Button>
          {l && (
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (
                  await remove("lessons/" + l.id, l.title, {
                    title: "Delete lesson?",
                    description:
                      "Removes this lesson, its progress, bookmark, and linked tasks. Independent notes and shared resources are preserved (lesson links are cleared).",
                    confirmLabel: "Delete lesson",
                  })
                ) {
                  close();
                }
              }}
            >
              Delete lesson
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}
