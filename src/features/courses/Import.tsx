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
  const [tab, set] = useState(
      (mode === "video" || mode === "playlist") && !youtube ? "manual" : mode,
    ),
    [text, input] = useState(""),
    [busy, wait] = useState(false),
    [videos, show] = useState<Video[]>([]),
    [selected, select] = useState<number[]>([]),
    [course, choose] = useState(ctx.course?.id || ""),
    [module, target] = useState(ctx.module?.id || ""),
    [name, title] = useState(""),
    [key, resetKey] = useState(() => crypto.randomUUID());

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
      if (!result.items.length) toast.info("This playlist returned no videos.");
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
              resetKey(crypto.randomUUID());
            }}
          >
            {["Playlist", "Videos", "Manual mode"][i]}
          </Button>
        ))}
      </div>
      {!youtube && !manual && (
        <div role="alert" className="text-sm">
          Automatic YouTube metadata preview requires <code>YOUTUBE_API_KEY</code>{" "}
          on the server. Use <strong>Manual mode</strong> to add watch, Shorts,
          live, embed, or <code>youtu.be</code> links directly.
        </div>
      )}
      {!manual && (
        <>
          <label>
            {playlist
              ? "YouTube playlist URL (paste one or more playlist links on separate lines)"
              : "Video URLs (watch, youtu.be, Shorts, live, embed)"}
            <textarea
              value={text}
              onChange={(e) => {
                input(e.target.value);
                show([]);
              }}
              placeholder={
                playlist
                  ? "https://www.youtube.com/playlist?list=..."
                  : "https://youtu.be/... or https://www.youtube.com/shorts/..."
              }
            />
          </label>
          <Button disabled={busy || !youtube || !text.trim()} onClick={preview}>
            {busy
              ? "Fetching…"
              : "Preview " + (playlist ? "playlist" : "videos")}
          </Button>
        </>
      )}
      {videos.length > 0 && (
        <>
          <h3>{name}</h3>
          <div className="row wrap text-sm">
            <label className="row">
              <input
                type="checkbox"
                checked={
                  !!available.length && available.length === selected.length
                }
                onChange={(e) => select(e.target.checked ? available : [])}
              />
              Select all available
            </label>
            <span className="grow" />
            <span className="tabular">
              {selected.length} selected ·{" "}
              {time(selected.reduce((n, i) => n + videos[i].duration, 0))}
            </span>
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
                  <img
                    width="84"
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    alt=""
                    src={v.thumbnail}
                  />
                )}
                <span className="min-w-0">
                  <span className="block truncate">
                    {v.title || "Unavailable or private"}
                  </span>
                  <small className="block tabular">
                    {v.available
                      ? [
                          v.creator,
                          time(v.duration),
                          v.duplicate && "Duplicate",
                          !v.embeddable && "Watch on YouTube only",
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : "Skipped during import"}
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
                    duration: Number(d.duration || 0),
                    creator: d.creator,
                  },
                ]
              : videos.flatMap((v, i) =>
                  selected.includes(i)
                    ? [
                        {
                          url: "https://www.youtube.com/watch?v=" + v.video_id,
                          title: v.title,
                          duration: v.duration,
                          creator: v.creator,
                          thumbnail: v.thumbnail,
                          embeddable: v.embeddable,
                        },
                      ]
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
              <small>
                Manual entry saves your link directly without contacting YouTube.
                Supports watch, Shorts, live, embed, and youtu.be URLs.
              </small>
              <label>
                YouTube video URL
                <input
                  type="url"
                  name="url"
                  required
                  placeholder="https://www.youtube.com/watch?v=..."
                />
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
