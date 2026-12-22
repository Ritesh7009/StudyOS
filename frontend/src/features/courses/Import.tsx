import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Modal, time, values } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { save, useAuth, useData } from "../../services/api";
import { close, useDialog } from "../../stores/dialog";
import type { Summary, Full } from "../../types";
type Video = {
  title: string;
  creator: string;
  thumbnail: string;
  duration: number;
  available: boolean;
  duplicate: boolean;
  video_id: string;
  embeddable: boolean;
};
export default function Import() {
  const { mode, ctx } = useDialog(),
    nav = useNavigate(),
    youtube = useAuth((s) => s.user!.youtube);
  const [tab, set] = useState(mode === "video" && !youtube ? "manual" : mode),
    [text, input] = useState(""),
    [busy, wait] = useState(false),
    [videos, show] = useState<Video[]>([]),
    [selected, select] = useState<number[]>([]),
    [course, choose] = useState(ctx.course?.id || ""),
    [module, target] = useState(ctx.module?.id || ""),
    [name, title] = useState(""),
    [key] = useState(() => crypto.randomUUID());
  const manual = tab === "manual",
    playlist = tab === "playlist";
  const list = useData<Summary[]>("courses?limit=200&sort=name"),
    full = useData<Full>("courses/" + course, !!course);
  const available = videos.flatMap((v, i) => (v.available ? [i] : []));
  async function preview() {
    wait(true);
    const result = await save<{ title: string; items: Video[] }>(
      "youtube/" + (playlist ? "playlists" : "videos") + "/preview",
      { urls: text.trim().split(/\s+/) },
      "POST",
      false,
    );
    if (result) {
      show(result.items);
      title(result.title);
      select(
        result.items.flatMap((v, i) =>
          v.available && !v.duplicate ? [i] : [],
        ),
      );
      if (!result.items.length) toast.info("This playlist is empty.");
    }
    wait(false);
  }
  return (
    <Modal title="Import from YouTube" close={close}>
      <div className="row wrap">
        {["playlist", "video", "manual"].map((t, i) => (
          <Button
            key={t}
            variant={t === tab ? "default" : "secondary"}
            onClick={() => {
              set(t);
              show([]);
              title("");
              input("");
            }}
          >
            {["Playlist", "Videos", "Manual mode"][i]}
          </Button>
        ))}
      </div>
      {!youtube && !manual && (
        <div role="alert">
          Automatic preview needs a YouTube Data API key on the server. Use
          manual mode for individual videos.
        </div>
      )}
      {!manual && (
        <>
          <label>
            {playlist ? "YouTube playlist URL" : "Video URLs, one per line"}
            <textarea
              value={text}
              onChange={(e) => {
                input(e.target.value);
                show([]);
              }}
              placeholder={
                playlist ? "Paste a playlist link" : "Paste YouTube links"
              }
            />
          </label>
          <Button disabled={busy || !youtube || !text.trim()} onClick={preview}>
            {busy
              ? "Working…"
              : "Preview " + (playlist ? "playlist" : "videos")}
          </Button>
        </>
      )}
      {videos.length > 0 && (
        <>
          <h3>{name}</h3>
          <div className="row wrap">
            <label className="row">
              <input
                type="checkbox"
                checked={
                  !!available.length && available.length === selected.length
                }
                onChange={(e) => select(e.target.checked ? available : [])}
              />
              Select all
            </label>
            <span className="grow" />
            {selected.length} selected ·{" "}
            {time(selected.reduce((n, i) => n + videos[i].duration, 0))}
          </div>
          <div className="max-h-64 overflow-auto">
            {videos.map((v, i) => (
              <label key={i} className="row line">
                <input
                  type="checkbox"
                  disabled={!v.available}
                  checked={selected.includes(i)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...selected, i]
                        : selected.filter((j) => j !== i),
                    )
                  }
                />
                {v.thumbnail && (
                  <img width="84" loading="lazy" alt="" src={v.thumbnail} />
                )}
                <span>
                  {v.title || "Unavailable or private"}
                  <small className="block">
                    {v.available &&
                      v.creator +
                        " · " +
                        time(v.duration) +
                        (v.duplicate ? " · Duplicate" : "") +
                        (!v.embeddable ? " · YouTube only" : "")}
                  </small>
                </span>
              </label>
            ))}
          </div>
        </>
      )}
      {(manual || videos.length > 0) && (
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            wait(true);
            const items = manual
              ? [
                  {
                    url: d.url,
                    title: d.title,
                    duration: Number(d.duration),
                    creator: d.creator,
                  },
                ]
              : videos.flatMap((v, i) =>
                  selected.includes(i)
                    ? [{ url: "https://youtu.be/" + v.video_id }]
                    : [],
                );
            const out = await save<{ course_id: string; count: number }>(
              "youtube/import",
              {
                items,
                key,
                manual,
                course_id: course || null,
                module_id: module || null,
                course_title: d.course_title,
                module_title: d.module_title,
              },
            );
            wait(false);
            if (out) {
              close();
              toast.success(
                "Imported " +
                  out.count +
                  " lesson" +
                  (out.count === 1 ? "" : "s"),
              );
              nav("/courses/" + out.course_id + "/build");
            }
          }}
        >
          {manual && (
            <>
              <p>Manual video entry. No metadata will be fetched.</p>
              <label>
                YouTube video URL
                <input type="url" name="url" required />
              </label>
              <label>
                Lesson title
                <input required name="title" />
              </label>
              <div className="pair">
                <label>
                  Creator
                  <input name="creator" />
                </label>
                <label>
                  Duration (seconds)
                  <input type="number" name="duration" min="0" />
                </label>
              </div>
            </>
          )}
          <label>
            Destination course
            <select
              value={course}
              onChange={(e) => {
                choose(e.target.value);
                target("");
              }}
            >
              <option value="">New course</option>
              {list.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          {!course ? (
            <label>
              New course title
              <input name="course_title" required defaultValue={name} />
            </label>
          ) : (
            <label>
              Destination module
              <select value={module} onChange={(e) => target(e.target.value)}>
                <option value="">New module</option>
                {full.data?.modules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!module && (
            <label>
              New module title
              <input
                name="module_title"
                required
                defaultValue={name || "Lessons"}
              />
            </label>
          )}
          <Button disabled={busy || (!manual && !selected.length)}>
            {manual ? "Add video" : "Import selected"}
          </Button>
        </form>
      )}
    </Modal>
  );
}
