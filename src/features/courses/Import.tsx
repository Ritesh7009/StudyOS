import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Plus,
  Trash2,
  ListVideo,
  Layers,
  FilePlus2,
  CheckCircle2,
  AlertTriangle,
  Search,
  ArrowUp,
  ArrowDown,
  Link2,
} from "lucide-react";
import { toast } from "sonner";
import { Modal, time, mins, values } from "../../components/ui/common";
import { AutoScaleInput } from "../../components/ui/skiper";
import { LabeledProgressBar } from "../../components/ui/flagship";
import { pluralize } from "../../lib/format";
import { Button } from "../../components/ui/button";
import { api, qc, save, useAuth, useData } from "../../services/api";
import {
  importStructuredCourse,
  type ImportCourseResult,
  type ImportProgress,
  type ImportVideoItem,
} from "../../services/firestoreApi";
import { close as closeDialog, open } from "../../stores/dialog";
import { confirmDialog } from "../../stores/confirm";
import type { Course, Full, Summary } from "../../types";
import { levels } from "./Forms";
import VirtualVideoList, {
  type ModuleSlot,
  type PreviewVideo,
} from "./VirtualVideoList";

type PlaylistMeta = {
  id: string;
  title: string;
  description: string;
  creator: string;
  thumbnail: string;
  item_count: number;
  available_count: number;
  unavailable_count: number;
  non_embeddable_count: number;
  total_duration: number;
  warning?: string;
};

type PreviewResponse = {
  title: string;
  description?: string;
  creator?: string;
  creators?: string[];
  thumbnail?: string;
  total_duration?: number;
  items: PreviewVideo[];
  warnings?: string[];
  playlists?: string[];
  playlist_details?: PlaylistMeta[];
};

type CreatorTab = "scratch" | "playlist" | "multi";
type VideoFilter =
  | "all"
  | "selected"
  | "available"
  | "unavailable"
  | "non_embeddable"
  | "duplicates";
type PlaylistOrgMode = "single" | "multi";
type MultiOrgMode = "per_playlist" | "single" | "custom";

function PlaylistThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="pl-thumb" aria-hidden="true">
        <ListVideo />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="pl-thumb"
      onError={() => setFailed(true)}
    />
  );
}

import { suggestChapters } from "../../lib/chapters";

function splitLines(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .flatMap((line) => line.trim().split(/\s+/))
    .map((u) => u.trim())
    .filter(Boolean);
}

function isYouTubeSource(raw: string, playlist = false): boolean {
  try {
    const url = new URL(raw);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(url.hostname) &&
      (!playlist || Boolean(url.searchParams.get("list")))
    );
  } catch {
    return false;
  }
}

function toImportItem(v: PreviewVideo): ImportVideoItem {
  return {
    url: `https://www.youtube.com/watch?v=${v.video_id}`,
    video_id: v.video_id,
    title: v.title,
    duration: v.duration,
    creator: v.creator,
    thumbnail: v.thumbnail,
    embeddable: v.embeddable,
  };
}

function defaultTabForMode(mode: string): CreatorTab {
  if (mode === "course") return "scratch";
  if (mode === "video" || mode === "multi") return "multi";
  return "playlist";
}

export default function Import({ scratch = false }: { scratch?: boolean }) {
  const params = new URLSearchParams(location.search);
  const mode = scratch ? "course" : params.get("method") || "";
  const id = (key: string) =>
    /^[\w-]{1,128}$/.test(params.get(key) || "") ? params.get(key)! : "";
  const nav = useNavigate();
  const youtube = useAuth((s) => !!s.user?.youtube);
  const addingToExisting = !!id("course");
  const [step, setStep] = useState(mode ? 1 : 0);
  const lastPreview = useRef("");
  const [thumbnail, setThumbnail] = useState("");
  const [manual, setManual] = useState<Record<string, string>>({});
  const manualDirty = Object.entries(manual).some(
    ([name, value]) => value !== (name === "module_title" ? "Lessons" : ""),
  );
  const stages = ["Method", "Sources", "Select lessons", "Organize", "Review"];
  function close() {
    if (scratch) closeDialog();
    else
      nav(
        addingToExisting ? "/courses/" + id("course") + "/build" : "/courses",
        { replace: true },
      );
  }
  const [tab, setTab] = useState<CreatorTab>(() => defaultTabForMode(mode));
  const [manualOpen, setManualOpen] = useState(
    () => !youtube && (mode === "multi" || mode === "video"),
  );

  // Source URL inputs
  const [playlistUrl, setPlaylistUrl] = useState("");
  const [multiPlaylistText, setMultiPlaylistText] = useState("");
  const [multiVideoText, setMultiVideoText] = useState("");

  // Preview state
  const [fetching, setFetching] = useState(false);
  const [previewError, setPreviewError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [playlistDetails, setPlaylistDetails] = useState<PlaylistMeta[]>([]);
  const [creators, setCreators] = useState<string[]>([]);
  const [videos, setVideos] = useState<PreviewVideo[]>([]);
  const [selectedSet, setSelectedSet] = useState<Set<number>>(() => new Set());
  const [suggestedTitle, setSuggestedTitle] = useState("");

  // Course metadata
  const [destCourseId, setDestCourseId] = useState(id("course"));
  const [destModuleId, setDestModuleId] = useState(id("module"));
  const [courseTitle, setCourseTitle] = useState("");
  const [courseDesc, setCourseDesc] = useState("");
  const [courseDifficulty, setCourseDifficulty] = useState("Beginner");
  const [courseCategory, setCourseCategory] = useState("YouTube");
  const [courseCover, setCourseCover] = useState("Playlist");
  const [courseTags, setCourseTags] = useState("youtube");
  const [courseObjectives, setCourseObjectives] = useState("");
  const [coursePrerequisites, setCoursePrerequisites] = useState("");
  const [courseDeadline, setCourseDeadline] = useState("");

  // Filter & selection controls
  const [search, setSearch] = useState("");
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("all");
  const [rangeFrom, setRangeFrom] = useState("1");
  const [rangeTo, setRangeTo] = useState("");

  // Module organization state
  const [playlistOrg, setPlaylistOrg] = useState<PlaylistOrgMode>("single");
  const [multiOrg, setMultiOrg] = useState<MultiOrgMode>("per_playlist");
  const [singleModuleTitle, setSingleModuleTitle] = useState("");
  const [modules, setModules] = useState<ModuleSlot[]>([]);
  const [playlistModuleMap, setPlaylistModuleMap] = useState<
    Record<string, string>
  >({});
  const [videoModuleMap, setVideoModuleMap] = useState<Record<number, string>>(
    {},
  );
  const [splitCount, setSplitCount] = useState("4");
  const [splitSize, setSplitSize] = useState("25");
  const [bulkModuleId, setBulkModuleId] = useState("");
  const [skipDuplicates, setSkipDuplicates] = useState(true);

  // Import & result state
  const [importKey, setImportKey] = useState(() => crypto.randomUUID());
  const [importing, setImporting] = useState(false);
  const cancelImportRef = useRef(false);
  const [progress, setProgress] = useState<ImportProgress | null>(null);
  const [result, setResult] = useState<ImportCourseResult | null>(null);
  const [scratchCreated, setScratchCreated] = useState<Course | null>(null);

  const courseList = useData<Summary[]>(
    "courses?sort=name",
    !scratch && step >= 3,
  );
  const dirty = !!(
    playlistUrl ||
    multiPlaylistText ||
    multiVideoText ||
    videos.length ||
    manualDirty
  );
  const sourceKey = JSON.stringify([
    tab,
    playlistUrl,
    multiPlaylistText,
    multiVideoText,
  ]);
  useEffect(() => {
    if (scratch || result || !dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [scratch, dirty, result]);
  useEffect(() => {
    if (!scratch) document.querySelector(".studio-main")?.scrollTo(0, 0);
    if (!scratch) document.querySelector<HTMLElement>(".studio h1")?.focus();
  }, [step, scratch]);
  async function leave() {
    if (importing || fetching) return;
    if (
      !dirty ||
      (await confirmDialog({
        title: "Discard import?",
        description: "Unsaved selections and module names will be lost.",
        confirmLabel: "Discard import",
        destructive: true,
      }))
    )
      close();
  }
  const selectedCourseFull = useData<Full>(
    "courses/" + destCourseId,
    Boolean(destCourseId) && tab !== "scratch",
  );

  const existingVideoIds = useMemo(() => {
    const ids = new Set<string>();
    const full = destCourseId ? selectedCourseFull.data : undefined;
    full?.modules.forEach((m) =>
      m.lessons.forEach((l) => {
        if (l.video_id) ids.add(l.video_id);
      }),
    );
    return ids;
  }, [destCourseId, selectedCourseFull.data]);

  // Derived video counts & filtered view
  const stats = useMemo(() => {
    let available = 0;
    let unavailable = 0;
    let nonEmbeddable = 0;
    let duplicates = 0;
    let totalDuration = 0;
    const distinctCreators = new Set<string>();

    videos.forEach((v) => {
      if (!v.available) {
        unavailable++;
        return;
      }
      available++;
      if (v.creator) distinctCreators.add(v.creator);
      const inCourse = existingVideoIds.has(v.video_id);
      if (v.duplicate || inCourse) duplicates++;
      else totalDuration += v.duration;
      if (!v.embeddable) nonEmbeddable++;
    });

    return {
      total: videos.length,
      available,
      unavailable,
      nonEmbeddable,
      duplicates,
      totalDuration,
      selectedCount: selectedSet.size,
      creatorCount: distinctCreators.size,
    };
  }, [videos, selectedSet, existingVideoIds]);

  const filteredIndices = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: number[] = [];
    videos.forEach((v, i) => {
      const inCourse = Boolean(v.video_id && existingVideoIds.has(v.video_id));
      if (videoFilter === "selected" && !selectedSet.has(i)) return;
      if (videoFilter === "available" && !v.available) return;
      if (videoFilter === "unavailable" && v.available) return;
      if (videoFilter === "non_embeddable" && (!v.available || v.embeddable))
        return;
      if (videoFilter === "duplicates" && !(v.duplicate || inCourse)) return;
      if (q) {
        const hay =
          `${v.title} ${v.creator} ${v.video_id} ${v.playlist_title || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      out.push(i);
    });
    return out;
  }, [videos, search, videoFilter, selectedSet, existingVideoIds]);

  // Reset preview cleanly when switching tabs
  async function switchTab(next: CreatorTab) {
    if (next === "scratch") {
      open("course");
      return;
    }
    if (next === tab) {
      setStep(1);
      return;
    }
    if (
      videos.length &&
      !(await confirmDialog({
        title: "Change import method?",
        description: "This replaces your current lesson selection.",
        confirmLabel: "Change method",
      }))
    )
      return;
    setStep(1);
    setTab(next);
    setVideos([]);
    setPlaylistDetails([]);
    setCreators([]);
    setWarnings([]);
    setPreviewError("");
    setSelectedSet(new Set());
    setModules([]);
    setPlaylistModuleMap({});
    setVideoModuleMap({});
    setSearch("");
    setVideoFilter("all");
    setSuggestedTitle("");
    setResult(null);
    setScratchCreated(null);
    setProgress(null);
    setImportKey(crypto.randomUUID());
    if (next === "multi" && !youtube) setManualOpen(true);
    else setManualOpen(false);
  }

  function applyPreviewResult(
    data: PreviewResponse,
    isSinglePlaylist: boolean,
  ) {
    const items = data.items || [];
    const pDetails = data.playlist_details || [];

    setVideos(items);
    lastPreview.current = sourceKey;
    setThumbnail(
      data.thumbnail ||
        pDetails[0]?.thumbnail ||
        items.find((v) => v.thumbnail)?.thumbnail ||
        "",
    );
    if (items.length) setStep(2);
    setPlaylistDetails(pDetails);
    setCreators(data.creators || []);
    setWarnings(data.warnings || []);
    setSuggestedTitle(data.title || "");
    if (!destCourseId) {
      setCourseTitle((prev) =>
        !prev || prev === suggestedTitle ? data.title || "" : prev,
      );
      if (isSinglePlaylist && data.description) {
        setCourseDesc((prev) => prev || data.description || "");
      }
    }
    setSingleModuleTitle(data.title || "Lessons");
    setRangeFrom("1");
    setRangeTo(String(items.length));
    setSearch("");
    setVideoFilter("all");

    // Pre-select available non-duplicate videos not already in destination course.
    const nextSel = new Set<number>();
    items.forEach((v, i) => {
      if (v.available && !v.duplicate && !existingVideoIds.has(v.video_id)) {
        nextSel.add(i);
      }
    });
    setSelectedSet(nextSel);

    // Initialize sensible default modules.
    if (isSinglePlaylist) {
      const m1 = { id: crypto.randomUUID(), title: data.title || "Module 1" };
      setModules([m1]);
      setBulkModuleId(m1.id);
      const vMap: Record<number, string> = {};
      items.forEach((_, i) => (vMap[i] = m1.id));
      setVideoModuleMap(vMap);
      setPlaylistOrg("single");
    } else {
      const mods: ModuleSlot[] = [];
      const pMap: Record<string, string> = {};
      for (const p of pDetails) {
        const slot = { id: crypto.randomUUID(), title: p.title };
        mods.push(slot);
        pMap[p.id] = slot.id;
      }
      const hasStandaloneVideos = items.some((v) => v.source_type === "video");
      let standaloneSlot: ModuleSlot | null = null;
      if (hasStandaloneVideos) {
        standaloneSlot = {
          id: crypto.randomUUID(),
          title: mods.length ? "Additional videos" : "Selected videos",
        };
        mods.push(standaloneSlot);
      }
      if (!mods.length) {
        mods.push({ id: crypto.randomUUID(), title: "Lessons" });
      }
      const vMap: Record<number, string> = {};
      items.forEach((v, i) => {
        if (v.playlist_id && pMap[v.playlist_id]) vMap[i] = pMap[v.playlist_id];
        else if (standaloneSlot) vMap[i] = standaloneSlot.id;
        else vMap[i] = mods[0].id;
      });
      setModules(mods);
      setPlaylistModuleMap(pMap);
      setVideoModuleMap(vMap);
      setBulkModuleId(mods[0].id);
      setMultiOrg(pDetails.length > 0 ? "per_playlist" : "single");
    }

    if (data.warnings?.length) {
      toast.warning(
        data.warnings.length === 1
          ? data.warnings[0]
          : `${data.warnings.length} source warning(s) while fetching metadata.`,
      );
    }
    if (!items.length) {
      toast.info("No videos were found for the provided link(s).");
    }
  }

  const canPreviewPlaylist =
    !fetching && !importing && youtube && isYouTubeSource(playlistUrl, true);

  async function runPreview() {
    if (lastPreview.current === sourceKey && videos.length) {
      setStep(2);
      return;
    }
    const links =
      tab === "playlist"
        ? [playlistUrl]
        : splitLines(multiPlaylistText + " " + multiVideoText);
    if (links.some((raw) => !isYouTubeSource(raw, tab === "playlist"))) {
      setPreviewError(
        "Use a complete YouTube " +
          (tab === "playlist" ? "playlist " : "") +
          "URL.",
      );
      return;
    }

    setPreviewError("");
    if (tab === "playlist") {
      const cleaned = playlistUrl.trim();
      if (!cleaned) {
        setPreviewError("Paste a YouTube playlist URL.");
        return;
      }
      setFetching(true);
      try {
        const data = await api<PreviewResponse>("youtube/preview", "POST", {
          playlist_urls: [cleaned],
          video_urls: [],
        });
        applyPreviewResult(data, true);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to preview playlist.";
        setPreviewError(msg);
        toast.error(msg);
      } finally {
        setFetching(false);
      }
    } else {
      const pUrls = links.filter(
        (raw) =>
          new URL(raw).searchParams.has("list") &&
          !splitLines(multiVideoText).includes(raw),
      );
      const vUrls = links.filter((raw) => !pUrls.includes(raw));
      if (!pUrls.length && !vUrls.length) {
        setPreviewError("Enter at least one playlist URL or video URL.");
        return;
      }
      setFetching(true);
      try {
        const data = await api<PreviewResponse>("youtube/preview", "POST", {
          playlist_urls: pUrls,
          video_urls: vUrls,
        });
        applyPreviewResult(data, false);
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Unable to preview sources.";
        setPreviewError(msg);
        toast.error(msg);
      } finally {
        setFetching(false);
      }
    }
  }

  // Selection helpers
  function toggleVideo(idx: number, checked: boolean) {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (checked) next.add(idx);
      else next.delete(idx);
      return next;
    });
  }

  function selectAllMatching() {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (const i of filteredIndices) {
        if (videos[i].available) next.add(i);
      }
      return next;
    });
  }

  function deselectAll() {
    setSelectedSet(new Set());
  }

  function excludeDuplicates() {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (const i of prev) {
        const v = videos[i];
        if (v.duplicate || existingVideoIds.has(v.video_id)) next.delete(i);
      }
      return next;
    });
  }

  function excludeNonEmbeddable() {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (const i of prev) {
        if (!videos[i].embeddable) next.delete(i);
      }
      return next;
    });
  }

  function applyRange(action: "select" | "deselect" | "assign") {
    const startNum = Math.max(1, Number.parseInt(rangeFrom, 10) || 1);
    const endNum = Math.min(
      videos.length,
      Number.parseInt(rangeTo, 10) || videos.length,
    );
    if (startNum > endNum) {
      toast.error("Range start must be less than or equal to range end.");
      return;
    }
    if (action === "assign") {
      if (!bulkModuleId) return;
      setVideoModuleMap((prev) => {
        const next = { ...prev };
        for (let i = startNum - 1; i < endNum; i++) {
          next[i] = bulkModuleId;
        }
        return next;
      });
      toast.success(
        `Assigned videos ${startNum}–${endNum} to selected module.`,
      );
      return;
    }
    setSelectedSet((prev) => {
      const next = new Set(prev);
      for (let i = startNum - 1; i < endNum; i++) {
        if (!videos[i].available) continue;
        if (action === "select") next.add(i);
        else next.delete(i);
      }
      return next;
    });
  }

  function assignAllSelectedToModule(moduleId: string) {
    if (!moduleId || !selectedSet.size) return;
    setVideoModuleMap((prev) => {
      const next = { ...prev };
      for (const i of selectedSet) next[i] = moduleId;
      return next;
    });
    toast.success(`Assigned ${selectedSet.size} selected videos to module.`);
  }

  // Module management helpers
  function addModule() {
    const slot = {
      id: crypto.randomUUID(),
      title: `Module ${modules.length + 1}`,
    };
    setModules((prev) => [...prev, slot]);
    if (!bulkModuleId) setBulkModuleId(slot.id);
  }

  function renameModule(id: string, title: string) {
    setModules((prev) => prev.map((m) => (m.id === id ? { ...m, title } : m)));
  }

  function removeModule(id: string) {
    if (modules.length <= 1) return;
    const remaining = modules.filter((m) => m.id !== id);
    const fallbackId = remaining[0].id;
    setModules(remaining);
    setVideoModuleMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (next[Number(k)] === id) next[Number(k)] = fallbackId;
      });
      return next;
    });
    setPlaylistModuleMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        if (next[k] === id) next[k] = fallbackId;
      });
      return next;
    });
    if (bulkModuleId === id) setBulkModuleId(fallbackId);
  }

  function moveModule(idx: number, delta: -1 | 1) {
    const target = idx + delta;
    if (target < 0 || target >= modules.length) return;
    setModules((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  async function groupByTitle() {
    const groups = suggestChapters(included.map(i => videos[i].title));
    if (groups.length < 2 || groups.length > 30) {
      toast.info("No clear chapter pattern. Try equal modules or a fixed chapter size.");
      return;
    }
    if (!await confirmDialog({
      title: "Use suggested chapters?",
      description: "Replace the current grouping with " + groups.length + " editable chapters in playlist order. " +
        groups.slice(0,4).map(g=>g.title).join(" · "),
      confirmLabel: "Use chapters",
    })) return;
    const assignments = {...videoModuleMap};
    const chapters = groups.map(group=>{
      const id = crypto.randomUUID();
      for (const index of group.indexes) assignments[included[index]] = id;
      return {id,title:group.title};
    });
    setModules(chapters);
    setVideoModuleMap(assignments);
    setBulkModuleId(chapters[0].id);
  }

  function splitIntoNModules() {
    const orderedSelected = included;
    if (!orderedSelected.length) {
      toast.error("Select at least one video first.");
      return;
    }
    const n = Math.max(2, Math.min(30, Number.parseInt(splitCount, 10) || 2));
    const groups = Math.min(n, orderedSelected.length);
    const nextMods: ModuleSlot[] = [];
    const nextMap: Record<number, string> = { ...videoModuleMap };
    for (let g = 0; g < groups; g++) {
      const slice = orderedSelected.slice(
        Math.floor((g * orderedSelected.length) / groups),
        Math.floor(((g + 1) * orderedSelected.length) / groups),
      );
      if (!slice.length) break;
      const slot = {
        id: crypto.randomUUID(),
        title: `Part ${g + 1}`,
      };
      nextMods.push(slot);
      slice.forEach((vidIdx) => (nextMap[vidIdx] = slot.id));
    }
    setModules(nextMods);
    setVideoModuleMap(nextMap);
    setBulkModuleId(nextMods[0]?.id || "");
    toast.success(
      `Divided ${orderedSelected.length} videos into ${nextMods.length} modules.`,
    );
  }

  function splitByChunkSize() {
    const orderedSelected = included;
    if (!orderedSelected.length) {
      toast.error("Select at least one video first.");
      return;
    }
    const size = Math.max(
      1,
      Math.min(500, Number.parseInt(splitSize, 10) || 25),
    );
    const nextMods: ModuleSlot[] = [];
    const nextMap: Record<number, string> = { ...videoModuleMap };
    for (let i = 0; i < orderedSelected.length; i += size) {
      const slice = orderedSelected.slice(i, i + size);
      const slot = {
        id: crypto.randomUUID(),
        title: `Module ${nextMods.length + 1} (${i + 1}–${i + slice.length})`,
      };
      nextMods.push(slot);
      slice.forEach((vidIdx) => (nextMap[vidIdx] = slot.id));
    }
    setModules(nextMods);
    setVideoModuleMap(nextMap);
    setBulkModuleId(nextMods[0]?.id || "");
    toast.success(
      `Divided ${orderedSelected.length} videos into ${nextMods.length} modules.`,
    );
  }

  function assignPlaylistToModule(playlistId: string, moduleId: string) {
    setPlaylistModuleMap((prev) => ({ ...prev, [playlistId]: moduleId }));
    setVideoModuleMap((prev) => {
      const next = { ...prev };
      videos.forEach((v, i) => {
        if (v.playlist_id === playlistId) next[i] = moduleId;
      });
      return next;
    });
  }

  // Per-module summary preview
  const isMultiModuleActive =
    (tab === "playlist" && playlistOrg === "multi") ||
    (tab === "multi" && multiOrg !== "single");

  const included = useMemo(() => {
    const seen = new Set(existingVideoIds);
    return [...selectedSet]
      .sort((a, b) => a - b)
      .filter((i) => {
        const v = videos[i];
        if (!v?.available || (skipDuplicates && seen.has(v.video_id)))
          return false;
        seen.add(v.video_id);
        return true;
      });
  }, [selectedSet, existingVideoIds, skipDuplicates, videos]);
  const plannedModuleStats = useMemo(() => {
    const counts = new Map<string, { count: number; duration: number }>();
    modules.forEach((m) => counts.set(m.id, { count: 0, duration: 0 }));
    for (const i of included) {
      const v = videos[i];
      if (!v || !v.available) continue;
      const mid =
        videoModuleMap[i] && counts.has(videoModuleMap[i])
          ? videoModuleMap[i]
          : modules[0]?.id;
      if (!mid) continue;
      const cur = counts.get(mid)!;
      cur.count += 1;
      cur.duration += v.duration;
    }
    return counts;
  }, [modules, included, videos, videoModuleMap]);

  const totalTime = included.reduce((n, i) => n + videos[i].duration, 0);
  const reviewModules = new Map<
    string,
    { title: string; count: number; duration: number }
  >();
  const moduleById = new Map(modules.map((m) => [m.id, m]));
  const playlistById = new Map(playlistDetails.map((p) => [p.id, p]));
  for (const i of included) {
    const video = videos[i];
    const m = moduleById.get(videoModuleMap[i]) || modules[0];
    const perPlaylist = tab === "multi" && multiOrg === "per_playlist";
    const key = !isMultiModuleActive
      ? "single"
      : perPlaylist
        ? video.playlist_id || "standalone"
        : m?.id;
    const title = !isMultiModuleActive
      ? selectedCourseFull.data?.modules.find((x) => x.id === destModuleId)
          ?.title ||
        singleModuleTitle ||
        suggestedTitle ||
        "Lessons"
      : perPlaylist
        ? playlistById.get(video.playlist_id || "")?.title ||
          (playlistDetails.length
            ? "Additional videos"
            : singleModuleTitle || "Selected videos")
        : m?.title || "Module";
    const summary = reviewModules.get(key) || { title, count: 0, duration: 0 };
    summary.count++;
    summary.duration += video.duration;
    reviewModules.set(key, summary);
  }
  const custom =
    (tab === "playlist" && playlistOrg === "multi") ||
    (tab === "multi" && multiOrg === "custom");
  // Execute structured import into Firestore
  async function handleImportSubmit() {
    if (importing) return;
    const orderedSelected = included;
    if (!orderedSelected.length) {
      toast.error("Select at least one available video to import.");
      return;
    }
    if (!destCourseId && !courseTitle.trim()) {
      toast.error("Enter a course title.");
      return;
    }

    const modulePlans: Array<{
      module_id?: string | null;
      title: string;
      items: ImportVideoItem[];
    }> = [];

    if (!isMultiModuleActive) {
      modulePlans.push({
        module_id: destCourseId && destModuleId ? destModuleId : null,
        title: singleModuleTitle.trim() || suggestedTitle || "Lessons",
        items: orderedSelected.map((i) => toImportItem(videos[i])),
      });
    } else if (tab === "multi" && multiOrg === "per_playlist") {
      const byPlaylist = new Map<
        string,
        { title: string; items: ImportVideoItem[] }
      >();
      for (const p of playlistDetails) {
        byPlaylist.set(p.id, { title: p.title, items: [] });
      }
      const standalone: ImportVideoItem[] = [];
      for (const i of orderedSelected) {
        const v = videos[i];
        if (v.playlist_id && byPlaylist.has(v.playlist_id)) {
          byPlaylist.get(v.playlist_id)!.items.push(toImportItem(v));
        } else {
          standalone.push(toImportItem(v));
        }
      }
      for (const entry of byPlaylist.values()) {
        if (entry.items.length)
          modulePlans.push({ title: entry.title, items: entry.items });
      }
      if (standalone.length) {
        modulePlans.push({
          title: playlistDetails.length
            ? "Additional videos"
            : singleModuleTitle.trim() || "Selected videos",
          items: standalone,
        });
      }
    } else {
      const buckets = new Map<
        string,
        { title: string; items: ImportVideoItem[] }
      >();
      modules.forEach((m) =>
        buckets.set(m.id, { title: m.title.trim() || "Module", items: [] }),
      );
      for (const i of orderedSelected) {
        const mid =
          videoModuleMap[i] && buckets.has(videoModuleMap[i])
            ? videoModuleMap[i]
            : modules[0]?.id;
        if (mid) buckets.get(mid)!.items.push(toImportItem(videos[i]));
      }
      for (const entry of buckets.values()) {
        if (entry.items.length)
          modulePlans.push({ title: entry.title, items: entry.items });
      }
    }

    if (!modulePlans.length) {
      toast.error("No videos assigned to any module.");
      return;
    }

    cancelImportRef.current = false;
    setImporting(true);
    setProgress({
      phase: "course",
      completed: 0,
      total: orderedSelected.length,
      batchIndex: 0,
      batchCount: Math.max(1, Math.ceil(orderedSelected.length / 400)),
      message: "Preparing import…",
    });

    try {
      const out = await importStructuredCourse(
        {
          key: importKey,
          course_id: destCourseId || null,
          course: {
            title:
              courseTitle.trim() || suggestedTitle || "Imported YouTube Course",
            description: courseDesc.trim(),
            category: courseCategory.trim() || "YouTube",
            cover: courseCover === "Playlist" ? "Alpine" : courseCover,
            playlistThumbnail: thumbnail,
            usePlaylistCover: courseCover === "Playlist",
            difficulty: courseDifficulty,
            tags: courseTags.trim() || "youtube",
            objectives: courseObjectives.trim(),
            prerequisites: coursePrerequisites.trim(),
            deadline: courseDeadline || null,
          },
          modules: modulePlans,
          skip_duplicates: skipDuplicates,
        },
        (p) => setProgress(p),
        { isCancelled: () => cancelImportRef.current },
      );
      await qc.invalidateQueries();
      setResult({
        ...out,
        skipped:
          out.skipped +
          (skipDuplicates ? selectedSet.size - included.length : 0),
      });
      if (out.cancelled) {
        toast.info(`Import cancelled. ${out.count} lesson(s) saved safely.`);
      } else if (out.partial) {
        toast.warning(
          `Saved ${out.count} lessons, but ${out.failed_count} failed. You can retry just the failed items.`,
        );
      } else {
        toast.success(
          `Saved ${out.count} lesson${out.count === 1 ? "" : "s"}${
            out.skipped
              ? ` (${out.skipped} duplicate${out.skipped === 1 ? "" : "s"} skipped)`
              : ""
          }`,
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to import course.";
      toast.error(msg);
    } finally {
      setImporting(false);
    }
  }

  // Retry only the failed batches from a partial import into the same course/modules.
  async function handleRetryFailed() {
    if (!result || !result.failed_batches.length) return;
    setImporting(true);
    try {
      const retryOut = await importStructuredCourse(
        {
          key: crypto.randomUUID(),
          course_id: result.course_id,
          modules: result.failed_batches.map((b) => ({
            module_id: b.module_id,
            title: b.module_title,
            items: b.items,
          })),
          skip_duplicates: skipDuplicates,
        },
        (p) => setProgress(p),
      );
      await qc.invalidateQueries();
      setResult({
        ...result,
        count: result.count + retryOut.count,
        module_count: result.module_count + retryOut.created_modules.length,
        created_modules: [
          ...result.created_modules,
          ...retryOut.created_modules,
        ],
        skipped: result.skipped + retryOut.skipped,
        first_lesson_id: result.first_lesson_id || retryOut.first_lesson_id,
        partial: retryOut.partial,
        cancelled: retryOut.cancelled,
        failed_count: retryOut.failed_count,
        failed_batches: retryOut.failed_batches,
        error: retryOut.error,
      });
      if (!retryOut.partial)
        toast.success(`All remaining ${retryOut.count} lessons saved.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retry failed.");
    } finally {
      setImporting(false);
    }
  }

  const modalTitle = result
    ? result.partial
      ? "Course imported with warnings"
      : "Course ready"
    : scratchCreated
      ? "Course created"
      : addingToExisting
        ? "Add YouTube content"
        : "Create course";

  // Success screen after YouTube import
  if (result) {
    const startHref = result.first_lesson_id
      ? `/courses/${result.course_id}/learn/${result.first_lesson_id}`
      : `/courses/${result.course_id}/learn/current`;
    return (
      <Modal title={modalTitle} close={close} lockClose={importing}>
        <div className="stack">
          <div className="row">
            {result.partial ? (
              <AlertTriangle className="amber shrink-0" />
            ) : (
              <CheckCircle2 className="green shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="truncate">
                {courseTitle || suggestedTitle || "Imported course"}
              </h2>
              <small className="tabular">
                {result.count} lesson{result.count === 1 ? "" : "s"} saved ·{" "}
                {result.module_count} module
                {result.module_count === 1 ? "" : "s"}
                {result.skipped > 0
                  ? ` · ${result.skipped} duplicate${result.skipped === 1 ? "" : "s"} skipped`
                  : ""}
                {result.failed_count > 0
                  ? ` · ${result.failed_count} failed`
                  : ""}
              </small>
            </div>
          </div>

          {result.partial && (
            <div className="card stack" role="alert">
              <div className="text-sm">
                <strong>Partial import saved safely.</strong>{" "}
                {result.failed_count} lessons could not be written
                {result.error ? `: ${result.error}` : "."}
              </div>
              <div className="row wrap">
                <Button disabled={importing} onClick={handleRetryFailed}>
                  {importing
                    ? "Retrying…"
                    : `Retry ${result.failed_count} failed items`}
                </Button>
                {progress && importing && (
                  <small className="tabular">{progress.message}</small>
                )}
              </div>
            </div>
          )}

          <fieldset disabled={importing} className="row wrap">
            {result.count > 0 && (
              <Button
                onClick={() => {
                  nav(startHref, { replace: true });
                }}
              >
                Open first lesson
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                nav("/courses/" + result.course_id + "/build", {
                  replace: true,
                });
              }}
            >
              Edit curriculum
            </Button>
            <span className="grow" />
            <Button
              variant="ghost"
              onClick={() =>
                nav("/courses/" + result.course_id, { replace: true })
              }
            >
              View course
            </Button>
          </fieldset>
        </div>
      </Modal>
    );
  }

  // Success screen after creating from scratch
  if (scratchCreated) {
    return (
      <Modal title={modalTitle} close={close}>
        <div className="stack">
          <div className="row">
            <CheckCircle2 className="green shrink-0" />
            <div className="min-w-0">
              <h2 className="truncate">{scratchCreated.title}</h2>
              <small>
                {[scratchCreated.difficulty, scratchCreated.category]
                  .filter(Boolean)
                  .join(" · ") || "Ready for modules and lessons"}
              </small>
            </div>
          </div>
          <div className="row wrap">
            <Button
              onClick={() => {
                close();
                nav(`/courses/${scratchCreated.id}/build`);
              }}
            >
              Edit curriculum
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                close();
                nav(`/courses/${scratchCreated.id}`);
              }}
            >
              View course
            </Button>
          </div>
        </div>
      </Modal>
    );
  }

  if (scratch)
    return (
      <Modal title="Create course" close={close} lockClose={importing}>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            setImporting(true);
            const out = await save<Course>("courses", {
              ...d,
              deadline: d.deadline || null,
              archived: false,
            });
            setImporting(false);
            if (out) setScratchCreated(out);
          }}
        >
          <label>
            Course title
            <input
              name="title"
              required
              autoFocus
              placeholder="e.g. Python Fundamentals"
            />
          </label>
          <label>
            Description
            <textarea
              name="description"
              placeholder="What will you learn in this course?"
            />
          </label>
          <div className="pair">
            <label>
              Difficulty
              <select name="difficulty" defaultValue="Beginner">
                {levels.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Category
              <input name="category" placeholder="e.g. Programming" />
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
                    defaultChecked={t === "Alpine"}
                  />
                  {t}
                </label>
              ))}
            </div>
          </fieldset>
          <details>
            <summary>Objectives, prerequisites, tags & deadline</summary>
            <div className="stack mt-3">
              {(
                ["objectives", "prerequisites", "tags", "deadline"] as const
              ).map((t) => (
                <label key={t} className="capitalize">
                  {t}
                  <input name={t} type={t === "deadline" ? "date" : "text"} />
                </label>
              ))}
            </div>
          </details>
          <Button disabled={importing}>
            {importing ? "Creating…" : "Create course"}
          </Button>
        </form>
      </Modal>
    );

  return (
    <main className="studio">
      <header>
        <div className="row">
          <h1 className="grow" tabIndex={-1}>
            Import Studio
          </h1>
          <Button
            variant="ghost"
            disabled={importing || fetching}
            onClick={leave}
          >
            Close
          </Button>
        </div>
        <ol className="studio-nav" aria-label="Import steps">
          {stages.map((name, i) => (
            <li
              key={name}
              aria-current={step === i ? "step" : undefined}
              className={i < step ? "past" : ""}
            >
              {i + 1}<span>. {name}</span>
            </li>
          ))}
        </ol>
      </header>
      <div className="studio-main stack">
        {step === 0 && (
          <div className="studio-methods">
            {!addingToExisting && (
              <button onClick={() => switchTab("scratch")}>
                <FilePlus2 />
                <strong>From scratch</strong>
                <small>Add your own modules and lessons.</small>
              </button>
            )}
            <button onClick={() => switchTab("playlist")}>
              <ListVideo />
              <strong>YouTube playlist</strong>
              <small>Choose lessons from one playlist.</small>
            </button>
            <button onClick={() => switchTab("multi")}>
              <Layers />
              <strong>Multiple playlists & videos</strong>
              <small>Combine sources or add a link manually.</small>
            </button>
          </div>
        )}
        {step === 1 && (
          <div className="stack">
            <div className="stack !gap-1">
              <div className="row wrap !gap-2">
                <small className="uppercase tracking-wider font-medium">
                  {tab === "playlist"
                    ? `YouTube playlist selected — Step 2 of ${stages.length}`
                    : `Multiple sources selected — Step 2 of ${stages.length}`}
                </small>
                <button
                  type="button"
                  className="link text-xs"
                  onClick={() => setStep(0)}
                >
                  Change method
                </button>
              </div>
              <h2>
                {tab === "playlist"
                  ? "Add a YouTube playlist"
                  : "Add playlists and videos"}
              </h2>
            </div>
            {!youtube && !manualOpen && (
              <div role="alert" className="text-sm">
                Automatic preview is unavailable. Choose multiple sources, then{" "}
                <strong>Manual link entry</strong> to add videos.
              </div>
            )}

            {/* Toggle manual entry in multi mode */}
            {tab === "multi" && (
              <div className="row wrap">
                <Button
                  type="button"
                  variant={!manualOpen ? "secondary" : "ghost"}
                  onClick={() => setManualOpen(false)}
                >
                  Preview with YouTube API
                </Button>
                <Button
                  type="button"
                  variant={manualOpen ? "secondary" : "ghost"}
                  onClick={() => setManualOpen(true)}
                >
                  Manual link entry
                </Button>
              </div>
            )}

            {/* Manual entry form */}
            {manualOpen && tab === "multi" ? (
              <form
                onChange={(e) => setManual(values(e.currentTarget))}
                className="stack"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const d = values(e.currentTarget);
                  setImporting(true);
                  try {
                    const out = await importStructuredCourse(
                      {
                        key: importKey,
                        course_id: destCourseId || null,
                        course: {
                          title: d.course_title || d.title,
                          category: "YouTube",
                          cover: "Alpine",
                          difficulty: "Beginner",
                          tags: "youtube",
                        },
                        modules: [
                          {
                            module_id:
                              destCourseId && destModuleId
                                ? destModuleId
                                : null,
                            title: d.module_title || "Lessons",
                            items: [
                              {
                                url: d.url,
                                title: d.title,
                                creator: d.creator,
                                duration: Number(d.duration || 0),
                              },
                            ],
                          },
                        ],
                      },
                      (p) => setProgress(p),
                    );
                    await qc.invalidateQueries();
                    setCourseTitle(d.course_title || d.title);
                    setResult(out);
                  } catch (err) {
                    toast.error(
                      err instanceof Error
                        ? err.message
                        : "Could not add video.",
                    );
                  } finally {
                    setImporting(false);
                  }
                }}
              >
                <small>
                  Saves a YouTube link directly without contacting YouTube.
                  Supports watch, Shorts, live, embed, and youtu.be URLs.
                </small>
                <label>
                  YouTube video URL
                  <input
                    type="url"
                    name="url"
                    defaultValue={manual.url}
                    required
                    placeholder="https://www.youtube.com/watch?v=..."
                  />
                </label>
                <label>
                  Lesson title
                  <input required name="title" defaultValue={manual.title} />
                </label>
                <div className="pair">
                  <label>
                    Creator
                    <input name="creator" defaultValue={manual.creator} />
                  </label>
                  <label>
                    Duration (seconds)
                    <input
                      type="number"
                      name="duration"
                      defaultValue={manual.duration}
                      min="0"
                    />
                  </label>
                </div>
                {!destCourseId && (
                  <label>
                    Course title
                    <input
                      name="course_title"
                      defaultValue={manual.course_title}
                      required
                      placeholder="e.g. Saved Talks"
                    />
                  </label>
                )}
                {!destModuleId && (
                  <label>
                    Module title
                    <input
                      name="module_title"
                      required
                      defaultValue={manual.module_title ?? "Lessons"}
                    />
                  </label>
                )}
                <Button disabled={importing}>
                  {importing ? "Adding…" : "Add video"}
                </Button>
              </form>
            ) : (
              <>
                {/* URL input step */}
                {tab === "playlist" ? (
                  <div className="stack">
                    <p className="text-sm muted">
                      Preview the playlist, then choose the lessons you want to
                      keep.
                    </p>
                    <label>
                      YouTube playlist URL
                      <AutoScaleInput
                        type="url"
                        leadingIcon={<Link2 className="w-4 h-4" />}
                        aria-describedby={canPreviewPlaylist ? "playlist-enter-hint" : undefined}
                        onKeyDown={(event) => {
                          if (
                            event.key !== "Enter" ||
                            event.nativeEvent.isComposing ||
                            !canPreviewPlaylist
                          ) return;
                          event.preventDefault();
                          if (!event.repeat) void runPreview();
                        }}
                        value={playlistUrl}
                        onChange={(nextVal) => {
                          setPlaylistUrl(nextVal);
                          if (previewError) setPreviewError("");
                        }}
                        placeholder="https://www.youtube.com/playlist?list=..."
                      />
                    </label>
                    {canPreviewPlaylist && (
                      <small id="playlist-enter-hint" className="playlist-enter-hint">
                        <kbd>Enter</kbd> to preview
                      </small>
                    )}
                  </div>
                ) : (
                  <div className="pair">
                    <label>
                      YouTube playlist URLs (one per line, up to 20)
                      <textarea
                        rows={4}
                        value={multiPlaylistText}
                        onChange={(e) => {
                          setMultiPlaylistText(e.target.value);
                          if (previewError) setPreviewError("");
                        }}
                        placeholder={
                          "https://www.youtube.com/playlist?list=...\nhttps://www.youtube.com/playlist?list=..."
                        }
                      />
                    </label>
                    <label>
                      Individual video URLs (one per line, up to 100)
                      <textarea
                        rows={4}
                        value={multiVideoText}
                        onChange={(e) => {
                          setMultiVideoText(e.target.value);
                          if (previewError) setPreviewError("");
                        }}
                        placeholder={
                          "https://youtu.be/...\nhttps://www.youtube.com/watch?v=..."
                        }
                      />
                    </label>
                  </div>
                )}

                {previewError && (
                  <div role="alert" className="text-sm">
                    {previewError}
                  </div>
                )}

                <div className="row wrap">
                  <Button
                    type="button"
                    disabled={
                      fetching ||
                      importing ||
                      !youtube ||
                      (tab === "playlist"
                        ? !playlistUrl.trim()
                        : !multiPlaylistText.trim() && !multiVideoText.trim())
                    }
                    onClick={runPreview}
                  >
                    {fetching
                      ? "Fetching metadata…"
                      : previewError
                        ? "Retry preview"
                        : tab === "playlist"
                          ? "Preview playlist"
                          : "Preview sources"}
                  </Button>
                  {videos.length > 0 && (
                    <small className="tabular">
                      {stats.total} loaded · {stats.available} available
                      {stats.unavailable > 0
                        ? ` · ${stats.unavailable} unavailable`
                        : ""}
                      {stats.nonEmbeddable > 0
                        ? ` · ${stats.nonEmbeddable} watch on YouTube only`
                        : ""}
                    </small>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {step > 0 && warnings.length > 0 && (
          <div className="card stack" role="alert">
            <div className="row">
              <AlertTriangle className="amber shrink-0" />
              <strong className="text-sm">
                Some items had warnings during preview
              </strong>
            </div>
            <div className="stack !gap-1 text-xs">
              {warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          </div>
        )}

        {/* Loaded preview content */}
        {step >= 2 && videos.length > 0 && (
          <div className="stack">
            {step === 2 && (
              <>
                {!destCourseId && !isMultiModuleActive && (
                  <section className="quick-import">
                    <label>Quick import · Course title
                      <input value={courseTitle} onChange={e=>setCourseTitle(e.target.value)} maxLength={160} />
                    </label>
                    <Button disabled={importing || !courseTitle.trim() || !included.length} onClick={handleImportSubmit}>
                      {importing ? "Saving course…" : "Create course with " + included.length + " selected"}
                    </Button>
                    <small>Creates one module in the selected order. Choose Next to customize chapters.</small>
                  </section>
                )}
                {playlistDetails.length > 0 && (
                  <div className="stack !gap-2">
                    {playlistDetails.map((p) => (
                      <div className="pl-summary" key={p.id}>
                        <PlaylistThumb src={p.thumbnail} alt={p.title} />
                        <div className="min-w-0 grow stack !gap-1">
                          <h3 className="truncate">{p.title}</h3>
                          <small className="tabular">
                            {[
                              p.creator,
                              `${p.available_count} available`,
                              p.unavailable_count > 0 &&
                                `${p.unavailable_count} unavailable`,
                              p.non_embeddable_count > 0 &&
                                `${p.non_embeddable_count} YouTube-only`,
                              mins(p.total_duration),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                          {p.description && (
                            <small className="line-clamp-2">
                              {p.description}
                            </small>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {tab === "multi" && creators.length > 1 && (
                  <small className="tabular">
                    Combining videos from {creators.length} creators:{" "}
                    {creators.slice(0, 5).join(", ")}
                    {creators.length > 5
                      ? ` and ${creators.length - 5} more`
                      : ""}
                  </small>
                )}
              </>
            )}
            {step === 3 && (
              <>
                <div className="card stack">
                  <div className="pair">
                    <label>
                      Destination course
                      <select
                        value={destCourseId}
                        onChange={(e) => {
                          setDestCourseId(e.target.value);
                          setDestModuleId("");
                        }}
                      >
                        <option value="">Create new course</option>
                        {courseList.data?.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    {!destCourseId ? (
                      <label>
                        Course title
                        <input
                          required
                          value={courseTitle}
                          onChange={(e) => setCourseTitle(e.target.value)}
                          placeholder="Course title"
                        />
                      </label>
                    ) : (
                      !isMultiModuleActive && (
                        <label>
                          Destination module
                          <select
                            value={destModuleId}
                            onChange={(e) => setDestModuleId(e.target.value)}
                          >
                            <option value="">Create new module</option>
                            {selectedCourseFull.data?.modules.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.title}
                              </option>
                            ))}
                          </select>
                        </label>
                      )
                    )}
                  </div>

                  {!destCourseId && (
                    <>
                      <label>
                        Course description
                        <textarea
                          rows={2}
                          value={courseDesc}
                          onChange={(e) => setCourseDesc(e.target.value)}
                          placeholder="Optional overview or study goals"
                        />
                      </label>
                      <details>
                        <summary>
                          Difficulty, category, cover & metadata
                        </summary>
                        <div className="stack mt-3">
                          <div className="pair">
                            <label>
                              Difficulty
                              <select
                                value={courseDifficulty}
                                onChange={(e) =>
                                  setCourseDifficulty(e.target.value)
                                }
                              >
                                {levels.map((l) => (
                                  <option key={l}>{l}</option>
                                ))}
                              </select>
                            </label>
                            <label>
                              Category
                              <input
                                value={courseCategory}
                                onChange={(e) =>
                                  setCourseCategory(e.target.value)
                                }
                              />
                            </label>
                          </div>
                          <div className="grid grid-cols-4 gap-2">
                            {[
                              ...(thumbnail ? ["Playlist"] : []),
                              "Alpine",
                              "Forest",
                              "Dusk",
                              "Slate",
                            ].map((t) => (
                              <label key={t} className={"cover " + t}>
                                <input
                                  type="radio"
                                  name="import_cover"
                                  value={t}
                                  checked={
                                    (courseCover === "Playlist" && !thumbnail
                                      ? "Alpine"
                                      : courseCover) === t
                                  }
                                  onChange={() => setCourseCover(t)}
                                />
                                {t}
                              </label>
                            ))}
                          </div>
                          <div className="pair">
                            <label>
                              Tags
                              <input
                                value={courseTags}
                                onChange={(e) => setCourseTags(e.target.value)}
                              />
                            </label>
                            <label>
                              Deadline
                              <input
                                type="date"
                                value={courseDeadline}
                                onChange={(e) =>
                                  setCourseDeadline(e.target.value)
                                }
                              />
                            </label>
                          </div>
                          <label>
                            Objectives
                            <input
                              value={courseObjectives}
                              onChange={(e) =>
                                setCourseObjectives(e.target.value)
                              }
                            />
                          </label>
                          <label>
                            Prerequisites
                            <input
                              value={coursePrerequisites}
                              onChange={(e) =>
                                setCoursePrerequisites(e.target.value)
                              }
                            />
                          </label>
                        </div>
                      </details>
                    </>
                  )}
                </div>

                {/* Module Organization Section */}
                <div className="card stack">
                  <div className="row wrap">
                    <h3>Module organization</h3>
                    <span className="grow" />
                    <label className="row font-normal text-xs">
                      <input
                        type="checkbox"
                        checked={skipDuplicates}
                        onChange={(e) => setSkipDuplicates(e.target.checked)}
                      />
                      Skip duplicate videos on save
                    </label>
                  </div>

                  {tab === "playlist" ? (
                    <div className="row wrap">
                      <Button
                        type="button"
                        variant={
                          playlistOrg === "single" ? "default" : "secondary"
                        }
                        onClick={() => setPlaylistOrg("single")}
                      >
                        One module for all selected
                      </Button>
                      <Button
                        type="button"
                        variant={
                          playlistOrg === "multi" ? "default" : "secondary"
                        }
                        onClick={() => setPlaylistOrg("multi")}
                      >
                        Divide into multiple modules
                      </Button>
                    </div>
                  ) : (
                    <div className="row wrap">
                      <Button
                        type="button"
                        variant={
                          multiOrg === "per_playlist" ? "default" : "secondary"
                        }
                        onClick={() => setMultiOrg("per_playlist")}
                      >
                        One module per playlist
                      </Button>
                      <Button
                        type="button"
                        variant={
                          multiOrg === "single" ? "default" : "secondary"
                        }
                        onClick={() => setMultiOrg("single")}
                      >
                        All into one module
                      </Button>
                      <Button
                        type="button"
                        variant={
                          multiOrg === "custom" ? "default" : "secondary"
                        }
                        onClick={() => setMultiOrg("custom")}
                      >
                        Custom modules
                      </Button>
                    </div>
                  )}

                  {/* Single module title */}
                  {!isMultiModuleActive && (!destCourseId || !destModuleId) && (
                    <label>
                      Module title
                      <input
                        value={singleModuleTitle}
                        onChange={(e) => setSingleModuleTitle(e.target.value)}
                        placeholder="Lessons"
                      />
                    </label>
                  )}

                  {/* Per-playlist automatic summary */}
                  {tab === "multi" && multiOrg === "per_playlist" && (
                    <div className="stack !gap-1">
                      {playlistDetails.map((p) => {
                        const count = [...selectedSet].filter(
                          (i) => videos[i]?.playlist_id === p.id,
                        ).length;
                        const dur = [...selectedSet].reduce(
                          (n, i) =>
                            videos[i]?.playlist_id === p.id
                              ? n + videos[i].duration
                              : n,
                          0,
                        );
                        return (
                          <div key={p.id} className="row text-sm">
                            <span className="truncate grow">{p.title}</span>
                            <small className="tabular shrink-0">
                              {count} selected · {time(dur)}
                            </small>
                          </div>
                        );
                      })}
                      {videos.some((v) => v.source_type === "video") && (
                        <div className="row text-sm">
                          <span className="truncate grow">
                            {playlistDetails.length
                              ? "Additional videos"
                              : "Selected videos"}
                          </span>
                          <small className="tabular shrink-0">
                            {
                              [...selectedSet].filter(
                                (i) => videos[i]?.source_type === "video",
                              ).length
                            }{" "}
                            selected
                          </small>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Custom named modules editor (both single playlist split & multi custom) */}
                  {((tab === "playlist" && playlistOrg === "multi") ||
                    (tab === "multi" && multiOrg === "custom")) && (
                    <div className="stack">
                      <div className="row wrap">
                        <div className="row !gap-2">
                          <Button type="button" variant="secondary" onClick={groupByTitle}>Suggest chapters</Button>
                        </div>
                        <div className="row !gap-2">
                          <small>Split into</small>
                          <input
                            type="number"
                            min="2"
                            max="30"
                            className="!w-16 !py-1 !text-xs"
                            aria-label="Number of modules"
                            value={splitCount}
                            onChange={(e) => setSplitCount(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={splitIntoNModules}
                          >
                            Equal modules
                          </Button>
                        </div>
                        <div className="row !gap-2">
                          <small>Every</small>
                          <input
                            type="number"
                            min="1"
                            max="500"
                            className="!w-16 !py-1 !text-xs"
                            aria-label="Videos per module"
                            value={splitSize}
                            onChange={(e) => setSplitSize(e.target.value)}
                          />
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={splitByChunkSize}
                          >
                            Videos / module
                          </Button>
                        </div>
                        <span className="grow" />
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={addModule}
                        >
                          <Plus />
                          Add module
                        </Button>
                      </div>

                      {/* Assign whole playlists to a module in multi-custom mode */}
                      {tab === "multi" &&
                        multiOrg === "custom" &&
                        playlistDetails.length > 0 && (
                          <div className="stack !gap-2">
                            <small>
                              Assign each playlist to a module (combine multiple
                              playlists into one module):
                            </small>
                            {playlistDetails.map((p) => (
                              <div key={p.id} className="row wrap">
                                <span className="truncate grow text-sm">
                                  {p.title}
                                </span>
                                <select
                                  className="!w-56 !py-1 !text-xs"
                                  aria-label={`Target module for ${p.title}`}
                                  value={
                                    playlistModuleMap[p.id] ||
                                    modules[0]?.id ||
                                    ""
                                  }
                                  onChange={(e) =>
                                    assignPlaylistToModule(p.id, e.target.value)
                                  }
                                >
                                  {modules.map((m) => (
                                    <option key={m.id} value={m.id}>
                                      {m.title}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            ))}
                          </div>
                        )}

                      <div className="mod-grid">
                        {modules.map((m, idx) => {
                          const st = plannedModuleStats.get(m.id) || {
                            count: 0,
                            duration: 0,
                          };
                          return (
                            <div key={m.id} className="module stack !gap-2">
                              <div className="row !gap-1">
                                <input
                                  aria-label={`Module ${idx + 1} title`}
                                  className="!py-1 !text-xs font-medium"
                                  value={m.title}
                                  onChange={(e) =>
                                    renameModule(m.id, e.target.value)
                                  }
                                />
                                <button
                                  type="button"
                                  className="ghost p-1 rounded"
                                  title="Move up"
                                  aria-label="Move module up"
                                  disabled={idx === 0}
                                  onClick={() => moveModule(idx, -1)}
                                >
                                  <ArrowUp />
                                </button>
                                <button
                                  type="button"
                                  className="ghost p-1 rounded"
                                  title="Move down"
                                  aria-label="Move module down"
                                  disabled={idx === modules.length - 1}
                                  onClick={() => moveModule(idx, 1)}
                                >
                                  <ArrowDown />
                                </button>
                                {modules.length > 1 && (
                                  <button
                                    type="button"
                                    className="ghost p-1 rounded"
                                    title="Remove module"
                                    aria-label="Remove module"
                                    onClick={() => removeModule(m.id)}
                                  >
                                    <Trash2 />
                                  </button>
                                )}
                              </div>
                              <small className="tabular">
                                {st.count} video{st.count === 1 ? "" : "s"} ·{" "}
                                {time(st.duration)}
                              </small>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
            {(step === 2 || (step === 3 && custom)) && (
              <>
                {step === 3 && (
                  <div className="drop-modules row wrap">
                    {modules.map((m) => (
                      <span
                        className="drop-target"
                        key={m.id}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          const raw = e.dataTransfer.getData(
                            "application/x-currio-lesson",
                          );
                          if (!raw || !selectedSet.has(Number(raw))) return;
                          setVideoModuleMap((prev) => ({
                            ...prev,
                            [Number(raw)]: m.id,
                          }));
                          toast.success("Moved to " + m.title);
                        }}
                      >
                        {m.title} · {plannedModuleStats.get(m.id)?.count || 0}
                      </span>
                    ))}
                  </div>
                )}

                <div className="stack !gap-2">
                  <div className="row wrap">
                    <div className="input grow min-w-[200px]">
                      <Search />
                      <input
                        className="!border-0 !p-0 !bg-transparent"
                        placeholder="Search videos by title, creator, or ID…"
                        aria-label="Search previewed videos"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </div>
                    <select
                      className="!w-auto"
                      aria-label="Filter previewed videos"
                      value={videoFilter}
                      onChange={(e) =>
                        setVideoFilter(e.target.value as VideoFilter)
                      }
                    >
                      <option value="all">All ({stats.total})</option>
                      <option value="selected">
                        Selected ({stats.selectedCount})
                      </option>
                      <option value="available">
                        Available ({stats.available})
                      </option>
                      <option value="unavailable">
                        Unavailable ({stats.unavailable})
                      </option>
                      <option value="non_embeddable">
                        YouTube only ({stats.nonEmbeddable})
                      </option>
                      <option value="duplicates">
                        Duplicates ({stats.duplicates})
                      </option>
                    </select>
                  </div>

                  <div className="row wrap text-xs">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() =>
                        setSelectedSet(
                          new Set(
                            videos.flatMap((v, i) => (v.available ? [i] : [])),
                          ),
                        )
                      }
                    >
                      Select all
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={selectAllMatching}
                    >
                      Select matching (
                      {
                        filteredIndices.filter((i) => videos[i].available)
                          .length
                      }
                      )
                    </Button>
                    <Button type="button" variant="ghost" onClick={deselectAll}>
                      Deselect all
                    </Button>
                    {stats.duplicates > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={excludeDuplicates}
                      >
                        Skip duplicates
                      </Button>
                    )}
                    {stats.nonEmbeddable > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={excludeNonEmbeddable}
                      >
                        Skip YouTube-only
                      </Button>
                    )}
                    <span className="grow" />
                    <div className="row !gap-2">
                      <small>Range #</small>
                      <input
                        type="number"
                        min="1"
                        max={videos.length}
                        className="!w-16 !py-1 !text-xs"
                        aria-label="Range start"
                        value={rangeFrom}
                        onChange={(e) => setRangeFrom(e.target.value)}
                      />
                      <small>to</small>
                      <input
                        type="number"
                        min="1"
                        max={videos.length}
                        className="!w-16 !py-1 !text-xs"
                        aria-label="Range end"
                        value={rangeTo}
                        onChange={(e) => setRangeTo(e.target.value)}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => applyRange("select")}
                      >
                        Check
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => applyRange("deselect")}
                      >
                        Uncheck
                      </Button>
                    </div>
                  </div>

                  {((tab === "playlist" && playlistOrg === "multi") ||
                    (tab === "multi" && multiOrg === "custom")) &&
                    modules.length > 0 && (
                      <div className="row wrap">
                        <small>Bulk assign:</small>
                        <select
                          className="!w-48 !py-1 !text-xs"
                          aria-label="Bulk target module"
                          value={bulkModuleId || modules[0].id}
                          onChange={(e) => setBulkModuleId(e.target.value)}
                        >
                          {modules.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.title}
                            </option>
                          ))}
                        </select>
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => applyRange("assign")}
                        >
                          Assign range
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={!selectedSet.size}
                          onClick={() =>
                            assignAllSelectedToModule(
                              bulkModuleId || modules[0].id,
                            )
                          }
                        >
                          Assign all selected
                        </Button>
                      </div>
                    )}

                  <VirtualVideoList
                    indices={
                      step === 3
                        ? filteredIndices.filter((i) => selectedSet.has(i))
                        : filteredIndices
                    }
                    videos={videos}
                    selectedSet={selectedSet}
                    existingIds={existingVideoIds}
                    showModuleSelect={step === 3 && custom}
                    modules={modules}
                    videoModuleMap={videoModuleMap}
                    showSourcePlaylist={
                      tab === "multi" && playlistDetails.length > 1
                    }
                    onToggle={toggleVideo}
                    onAssignModule={(idx, mid) =>
                      setVideoModuleMap((prev) => ({ ...prev, [idx]: mid }))
                    }
                  />
                </div>
              </>
            )}
            {step === 4 && (
              <>
                <div className="row wrap">
                  {courseCover === "Playlist" && thumbnail && !destCourseId ? (
                    <PlaylistThumb src={thumbnail} alt="Course cover" />
                  ) : (
                    <div
                      className={
                        "cover " +
                        (selectedCourseFull.data?.cover || courseCover)
                      }
                    />
                  )}
                  <div className="grow">
                    <h2>{selectedCourseFull.data?.title || courseTitle}</h2>
                    <p>{selectedCourseFull.data?.description || courseDesc}</p>
                  </div>
                </div>
                <div>
                  <h3>
                    {pluralize(reviewModules.size, "module")} · {pluralize(included.length, "lesson")} ·{" "}
                    {time(totalTime)}
                  </h3>
                  <p>
                    {videos.length - included.length} excluded.{" "}
                    {skipDuplicates
                      ? "Skipping duplicate videos."
                      : "Keeping selected duplicates."}
                  </p>
                  {[...reviewModules.entries()].map(([key, m]) => (
                    <div className="line row" key={key}>
                      <span className="grow">{m.title}</span>
                      <small>
                        {pluralize(m.count, "lesson")} · {time(m.duration)}
                      </small>
                    </div>
                  ))}
                </div>
              </>
            )}

            {importing && progress && (
              <div
                className="card stack !gap-2"
                role="status"
                aria-live="polite"
              >
                <LabeledProgressBar
                  value={progress.completed}
                  max={Math.max(1, progress.total)}
                  label={progress.message}
                  ariaLabel="Import progress"
                />
                <div className="row justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      cancelImportRef.current = true;
                      toast.info("Stopping after the current batch finishes…");
                    }}
                  >
                    Cancel import
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
      <footer className="row wrap">
        {step > 0 && (
          <Button
            variant="secondary"
            disabled={fetching || importing}
            onClick={() => setStep(step - 1)}
          >
            Back
          </Button>
        )}
        <span className="grow" aria-live="polite">
          {step >= 2
            ? included.length + " selected · " + time(totalTime)
            : "Step " + (step + 1) + " of 5"}
        </span>
        {step === 2 && (
          <Button
            disabled={!selectedSet.size}
            onClick={() => {
              setSearch("");
              setVideoFilter("all");
              setStep(3);
            }}
          >
            Next
          </Button>
        )}
        {step === 3 && (
          <Button
            disabled={
              !included.length ||
              (!destCourseId && !courseTitle.trim()) ||
              !!(destCourseId && !selectedCourseFull.data)
            }
            onClick={() => setStep(4)}
          >
            Next
          </Button>
        )}
        {step === 4 && (
          <Button
            disabled={importing || !included.length}
            onClick={handleImportSubmit}
          >
            {importing
              ? "Importing…"
              : destCourseId
                ? "Add " + included.length + " lessons"
                : "Create course (" +
                  included.length +
                  (included.length === 1 ? " lesson)" : " lessons)")}
          </Button>
        )}
      </footer>
    </main>
  );
}
