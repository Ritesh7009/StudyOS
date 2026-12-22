import { useEffect, useRef, useState, type RefObject } from "react";
import type { Lesson } from "../../types";
export type Player = {
  getCurrentTime: () => number;
  seekTo: (t: number, allow: boolean) => void;
  destroy: () => void;
  getPlayerState: () => number;
};
type YTApi = { Player: new (el: HTMLElement, config: object) => Player };
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}
let loading: Promise<YTApi> | undefined;
function load() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return (loading ??= new Promise<YTApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    script.onerror = () => {
      loading = undefined;
      reject();
    };
    document.head.append(script);
  }));
}
export default function YouTube({
  lesson: l,
  player,
  checkpoint,
  seek,
}: {
  lesson: Lesson;
  player: RefObject<Player | null>;
  checkpoint: (seconds: number, end: boolean) => void;
  seek?: number;
}) {
  const host = useRef<HTMLDivElement>(null),
    [failed, fail] = useState(false),
    save = useRef(checkpoint);
  save.current = checkpoint;
  useEffect(() => {
    if (l.embeddable === false) return;
    let alive = true,
      ready = false,
      p: Player | undefined;
    const timer = setTimeout(() => {
      if (!ready) fail(true);
    }, 18000);
    function store(end = false) {
      if (ready && p) save.current(Math.floor(p.getCurrentTime() || 0), end);
    }
    const visibility = () => {
      if (document.hidden) store();
    };
    const interval = setInterval(() => {
      if (ready && p?.getPlayerState() === 1) store();
    }, 15000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", visibility);
    load()
      .then((yt) => {
        if (!alive) return;
        const el = document.createElement("div");
        host.current!.replaceChildren(el);
        p = new yt.Player(el, {
          videoId: l.video_id,
          width: "100%",
          height: "100%",
          playerVars: {
            origin: location.origin,
            playsinline: 1,
            start: seek ?? Math.max(l.start, l.progress?.seconds || 0),
            ...(l.end ? { end: l.end } : {}),
          },
          events: {
            onReady: () => {
              ready = true;
              player.current = p!;
              fail(false);
            },
            onStateChange: ({ data }: { data: number }) => {
              if (data === 2 || data === 0) store(data === 0);
            },
            onError: () => fail(true),
          },
        });
      })
      .catch(() => fail(true));
    return () => {
      alive = false;
      clearInterval(interval);
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", visibility);
      store();
      ready = false;
      player.current = null;
      p?.destroy();
    };
  }, [l.id]);
  return (
    <>
      {l.embeddable !== false && <div className="player" ref={host} />}
      {(failed || l.embeddable === false) && (
        <p role="alert">
          Playback unavailable here. You can still complete the lesson manually.
        </p>
      )}
      <a className="link text-sm" href={l.url} target="_blank" rel="noreferrer">
        Open on YouTube ↗
      </a>
    </>
  );
}
