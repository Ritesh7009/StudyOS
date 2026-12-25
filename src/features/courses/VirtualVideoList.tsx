import { useState, useRef, useMemo } from "react";
import { PlayCircle } from "lucide-react";
import { time } from "../../components/ui/common";

export type PreviewVideo = {
  video_id: string;
  title: string;
  creator: string;
  thumbnail: string;
  duration: number;
  available: boolean;
  duplicate: boolean;
  duplicate_of_index?: number | null;
  embeddable: boolean;
  source_type?: "playlist" | "video";
  playlist_id?: string | null;
  playlist_title?: string;
  source_index?: number;
};

export type ModuleSlot = {
  id: string;
  title: string;
};

const ROW_HEIGHT = 60;
const OVERSCAN = 6;
const VIEWPORT_HEIGHT = 360;

function VideoThumb({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="vid-thumb" aria-hidden="true">
        <PlayCircle />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      className="vid-thumb"
      onError={() => setFailed(true)}
    />
  );
}

export default function VirtualVideoList({
  indices,
  videos,
  selectedSet,
  existingIds,
  showModuleSelect,
  modules,
  videoModuleMap,
  showSourcePlaylist,
  onToggle,
  onAssignModule,
}: {
  indices: number[];
  videos: PreviewVideo[];
  selectedSet: Set<number>;
  existingIds: Set<string>;
  showModuleSelect: boolean;
  modules: ModuleSlot[];
  videoModuleMap: Record<number, string>;
  showSourcePlaylist: boolean;
  onToggle: (index: number, checked: boolean) => void;
  onAssignModule: (index: number, moduleId: string) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);

  const totalHeight = indices.length * ROW_HEIGHT;
  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const end = Math.min(
    indices.length,
    Math.ceil((scrollTop + VIEWPORT_HEIGHT) / ROW_HEIGHT) + OVERSCAN,
  );

  const visibleSlice = useMemo(
    () => indices.slice(start, end),
    [indices, start, end],
  );

  if (!indices.length) {
    return (
      <div className="card text-center">
        <small>No videos match the current search or filter.</small>
      </div>
    );
  }

  return (
    <div
      ref={viewportRef}
      className="vid-viewport"
      onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      role="list"
      aria-label="Previewed videos"
    >
      <div style={{ height: totalHeight, position: "relative" }}>
        {visibleSlice.map((videoIdx, localPos) => {
          const v = videos[videoIdx];
          const top = (start + localPos) * ROW_HEIGHT;
          const isChecked = selectedSet.has(videoIdx);
          const inCourse = Boolean(v.video_id && existingIds.has(v.video_id));
          const assignedMod = videoModuleMap[videoIdx] || modules[0]?.id || "";

          const statusParts: { text: string; tone?: "warn" | "danger" }[] = [];
          if (!v.available) {
            statusParts.push({
              text: "Unavailable or private (skipped)",
              tone: "danger",
            });
          } else {
            if (v.creator) statusParts.push({ text: v.creator });
            statusParts.push({ text: time(v.duration) });
            if (showSourcePlaylist && v.playlist_title) {
              statusParts.push({ text: v.playlist_title });
            }
            if (inCourse) {
              statusParts.push({ text: "Already in course", tone: "warn" });
            } else if (v.duplicate) {
              statusParts.push({ text: "Duplicate", tone: "warn" });
            }
            if (!v.embeddable) {
              statusParts.push({
                text: "Watch on YouTube only",
                tone: "warn",
              });
            }
          }

          return (
            <div
              key={`${v.video_id}-${videoIdx}`}
              role="listitem"
              draggable={showModuleSelect && isChecked}
              onDragStart={(e) =>
                e.dataTransfer.setData(
                  "application/x-currio-lesson",
                  String(videoIdx),
                )
              }
              title={v.title}
              className={`vid-row${v.available ? "" : " is-unavailable"}`}
              style={{
                position: "absolute",
                top,
                left: 0,
                right: 0,
                height: ROW_HEIGHT,
              }}
            >
              <span className="mono muted w-8 shrink-0 text-right tabular">
                {videoIdx + 1}
              </span>
              <input
                type="checkbox"
                disabled={!v.available}
                checked={isChecked}
                aria-label={`Select ${v.title || "unavailable video"}`}
                onChange={(e) => onToggle(videoIdx, e.target.checked)}
              />
              <VideoThumb src={v.available ? v.thumbnail : ""} />
              <div className="min-w-0 grow">
                <div className="truncate text-[13px] font-medium">
                  {v.title || "Unavailable or private video"}
                </div>
                <div className="truncate text-[12px] muted tabular">
                  {statusParts.map((part, i) => (
                    <span key={i}>
                      {i > 0 && " · "}
                      <span
                        className={
                          part.tone === "danger"
                            ? "danger"
                            : part.tone === "warn"
                              ? "amber"
                              : undefined
                        }
                      >
                        {part.text}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
              {showModuleSelect && v.available && modules.length > 0 && (
                <select
                  aria-label={`Module for ${v.title || "video"}`}
                  className="!w-40 shrink-0 !py-1 !text-xs"
                  value={assignedMod}
                  onChange={(e) => onAssignModule(videoIdx, e.target.value)}
                >
                  {modules.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
