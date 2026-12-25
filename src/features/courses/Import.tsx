import { useMemo, useRef, useState } from "react";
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
} from "lucide-react";
import { toast } from "sonner";
import { Modal, time, mins, values } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { api, qc, save, useAuth, useData } from "../../services/api";
import {
  importStructuredCourse,
  type ImportCourseResult,
  type ImportProgress,
  type ImportVideoItem,
} from "../../services/firestoreApi";
import { close, useDialog } from "../../stores/dialog";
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

function splitLines(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .flatMap((line) => line.trim().split(/\s+/))
    .map((u) => u.trim())
    .filter(Boolean);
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

export default function Import() {
  const { mode, ctx } = useDialog();
  const nav = useNavigate();
  const youtube = useAuth((s) => s.user!.youtube);
  const addingToExisting = Boolean(ctx.course && (mode === "playlist" || mode === "video"));

  const [tab, setTab] = useState<CreatorTab>(() => defaultTabForMode(mode));
  const [manualOpen, setManualOpen] = useState(
    () => !youtube && (mode === "playlist" || mode === "video"),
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
  const [destCourseId, setDestCourseId] = useState(ctx.course?.id || "");
  const [destModuleId, setDestModuleId] = useState(ctx.module?.id || "");
  const [courseTitle, setCourseTitle] = useState("");
  const [courseDesc, setCourseDesc] = useState("");
  const [courseDifficulty, setCourseDifficulty] = useState("Beginner");
  const [courseCategory, setCourseCategory] = useState("YouTube");
  const [courseCover, setCourseCover] = useState("Alpine");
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
  const [playlistModuleMap, setPlaylistModuleMap] = useState<Record<string, string>>({});
  const [videoModuleMap, setVideoModuleMap] = useState<Record<number, string>>({});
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

  const courseList = useData<Summary[]>("courses?limit=200&sort=name");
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
    let selectedDuration = 0;
    const distinctCreators = new Set<string>();

    videos.forEach((v, i) => {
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
      if (selectedSet.has(i)) selectedDuration += v.duration;
    });

    return {
      total: videos.length,
      available,
      unavailable,
      nonEmbeddable,
      duplicates,
      totalDuration,
      selectedDuration,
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
      if (videoFilter === "non_embeddable" && (!v.available || v.embeddable)) return;
      if (videoFilter === "duplicates" && !(v.duplicate || inCourse)) return;
      if (q) {
        const hay = `${v.title} ${v.creator} ${v.video_id} ${v.playlist_title || ""}`.toLowerCase();
        if (!hay.includes(q)) return;
      }
      out.push(i);
    });
    return out;
  }, [videos, search, videoFilter, selectedSet, existingVideoIds]);

  // Reset preview cleanly when switching tabs
  function switchTab(next: CreatorTab) {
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

  function applyPreviewResult(data: PreviewResponse, isSinglePlaylist: boolean) {
    const items = data.items || [];
    const pDetails = data.playlist_details || [];

    setVideos(items);
    setPlaylistDetails(pDetails);
    setCreators(data.creators || []);
    setWarnings(data.warnings || []);
    setSuggestedTitle(data.title || "");
    if (!destCourseId) {
      setCourseTitle((prev) => (!prev || prev === suggestedTitle ? data.title || "" : prev));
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

  async function runPreview() {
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
        const msg = err instanceof Error ? err.message : "Unable to preview playlist.";
        setPreviewError(msg);
        toast.error(msg);
      } finally {
        setFetching(false);
      }
    } else {
      const pUrls = splitLines(multiPlaylistText);
      const vUrls = splitLines(multiVideoText);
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
        const msg = err instanceof Error ? err.message : "Unable to preview sources.";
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
    const endNum = Math.min(videos.length, Number.parseInt(rangeTo, 10) || videos.length);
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
      toast.success(`Assigned videos ${startNum}–${endNum} to selected module.`);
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
    const slot = { id: crypto.randomUUID(), title: `Module ${modules.length + 1}` };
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

  function splitIntoNModules() {
    const orderedSelected = [...selectedSet].sort((a, b) => a - b);
    if (!orderedSelected.length) {
      toast.error("Select at least one video first.");
      return;
    }
    const n = Math.max(2, Math.min(30, Number.parseInt(splitCount, 10) || 2));
    const perMod = Math.ceil(orderedSelected.length / n);
    const nextMods: ModuleSlot[] = [];
    const nextMap: Record<number, string> = { ...videoModuleMap };
    for (let g = 0; g < n; g++) {
      const slice = orderedSelected.slice(g * perMod, (g + 1) * perMod);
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
    toast.success(`Divided ${orderedSelected.length} videos into ${nextMods.length} modules.`);
  }

  function splitByChunkSize() {
    const orderedSelected = [...selectedSet].sort((a, b) => a - b);
    if (!orderedSelected.length) {
      toast.error("Select at least one video first.");
      return;
    }
    const size = Math.max(1, Math.min(500, Number.parseInt(splitSize, 10) || 25));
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
    toast.success(`Divided ${orderedSelected.length} videos into ${nextMods.length} modules.`);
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

  const plannedModuleStats = useMemo(() => {
    const counts = new Map<string, { count: number; duration: number }>();
    modules.forEach((m) => counts.set(m.id, { count: 0, duration: 0 }));
    for (const i of selectedSet) {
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
  }, [modules, selectedSet, videos, videoModuleMap]);

  // Execute structured import into Firestore
  async function handleImportSubmit() {
    if (importing) return;
    const orderedSelected = [...selectedSet].sort((a, b) => a - b);
    if (!orderedSelected.length) {
      toast.error("Select at least one available video to import.");
      return;
    }
    if (!destCourseId && !courseTitle.trim()) {
      toast.error("Enter a course title.");
      return;
    }

    const modulePlans: Array<{ module_id?: string | null; title: string; items: ImportVideoItem[] }> = [];

    if (!isMultiModuleActive) {
      modulePlans.push({
        module_id: destCourseId && destModuleId ? destModuleId : null,
        title: singleModuleTitle.trim() || suggestedTitle || "Lessons",
        items: orderedSelected.map((i) => toImportItem(videos[i])),
      });
    } else if (tab === "multi" && multiOrg === "per_playlist") {
      const byPlaylist = new Map<string, { title: string; items: ImportVideoItem[] }>();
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
        if (entry.items.length) modulePlans.push({ title: entry.title, items: entry.items });
      }
      if (standalone.length) {
        modulePlans.push({
          title: playlistDetails.length ? "Additional videos" : singleModuleTitle.trim() || "Selected videos",
          items: standalone,
        });
      }
    } else {
      const buckets = new Map<string, { title: string; items: ImportVideoItem[] }>();
      modules.forEach((m) => buckets.set(m.id, { title: m.title.trim() || "Module", items: [] }));
      for (const i of orderedSelected) {
        const mid =
          videoModuleMap[i] && buckets.has(videoModuleMap[i])
            ? videoModuleMap[i]
            : modules[0]?.id;
        if (mid) buckets.get(mid)!.items.push(toImportItem(videos[i]));
      }
      for (const entry of buckets.values()) {
        if (entry.items.length) modulePlans.push({ title: entry.title, items: entry.items });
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
            title: courseTitle.trim() || suggestedTitle || "Imported YouTube Course",
            description: courseDesc.trim(),
            category: courseCategory.trim() || "YouTube",
            cover: courseCover,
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
      setResult(out);
      if (out.cancelled) {
        toast.info(`Import cancelled. ${out.count} lesson(s) saved safely.`);
      } else if (out.partial) {
        toast.warning(`Saved ${out.count} lessons, but ${out.failed_count} failed. You can retry just the failed items.`);
      } else {
        toast.success(
          `Saved ${out.count} lesson${out.count === 1 ? "" : "s"}${
            out.skipped ? ` (${out.skipped} duplicate${out.skipped === 1 ? "" : "s"} skipped)` : ""
          }`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to import course.";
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
          skip_duplicates: true,
        },
        (p) => setProgress(p),
      );
      await qc.invalidateQueries();
      setResult({
        ...result,
        count: result.count + retryOut.count,
        skipped: result.skipped + retryOut.skipped,
        first_lesson_id: result.first_lesson_id || retryOut.first_lesson_id,
        partial: retryOut.partial,
        failed_count: retryOut.failed_count,
        failed_batches: retryOut.failed_batches,
        error: retryOut.error,
      });
      if (!retryOut.partial) toast.success(`All remaining ${retryOut.count} lessons saved.`);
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
      <Modal title={modalTitle} close={close} xl={false}>
        <div className="stack">
          <div className="row">
            {result.partial ? (
              <AlertTriangle className="amber shrink-0" />
            ) : (
              <CheckCircle2 className="green shrink-0" />
            )}
            <div className="min-w-0">
              <h2 className="truncate">{courseTitle || suggestedTitle || "Imported course"}</h2>
              <small className="tabular">
                {result.count} lesson{result.count === 1 ? "" : "s"} saved · {result.module_count} module
                {result.module_count === 1 ? "" : "s"}
                {result.skipped > 0 ? ` · ${result.skipped} duplicate${result.skipped === 1 ? "" : "s"} skipped` : ""}
                {result.failed_count > 0 ? ` · ${result.failed_count} failed` : ""}
              </small>
            </div>
          </div>

          {result.partial && (
            <div className="card stack" role="alert">
              <div className="text-sm">
                <strong>Partial import saved safely.</strong> {result.failed_count} lessons could not be written
                {result.error ? `: ${result.error}` : "."}
              </div>
              <div className="row wrap">
                <Button disabled={importing} onClick={handleRetryFailed}>
                  {importing ? "Retrying…" : `Retry ${result.failed_count} failed items`}
                </Button>
                {progress && importing && <small className="tabular">{progress.message}</small>}
              </div>
            </div>
          )}

          <div className="row wrap">
            {result.count > 0 && (
              <Button
                onClick={() => {
                  close();
                  nav(startHref);
                }}
              >
                Start learning
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                close();
                nav(`/courses/${result.course_id}/build`);
              }}
            >
              Edit curriculum
            </Button>
            <span className="grow" />
            <Button variant="ghost" onClick={close}>
              Done
            </Button>
          </div>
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

  const showWide = tab !== "scratch" && videos.length > 0;

  return (
    <Modal title={modalTitle} close={close} xl={showWide} wide={!showWide} lockClose={importing}>
      {!addingToExisting && (
        <div className="seg" role="tablist" aria-label="Course creation method">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "scratch"}
            onClick={() => switchTab("scratch")}
            disabled={importing}
          >
            <FilePlus2 />
            From scratch
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "playlist"}
            onClick={() => switchTab("playlist")}
            disabled={importing}
          >
            <ListVideo />
            YouTube playlist
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "multi"}
            onClick={() => switchTab("multi")}
            disabled={importing}
          >
            <Layers />
            Multiple playlists & videos
          </button>
        </div>
      )}

      {tab !== "scratch" && (() => {
        const stepDone = [
          true,
          videos.length > 0,
          videos.length > 0 && selectedSet.size > 0,
          videos.length > 0 && selectedSet.size > 0 && (modules.length > 0 || Boolean(singleModuleTitle.trim()) || Boolean(destModuleId)),
          importing,
        ];
        const activeIdx = importing
          ? 4
          : videos.length === 0
            ? 1
            : selectedSet.size === 0
              ? 2
              : 3;
        const labels = ["Method", "Sources", "Preview", "Organize", "Confirm"];
        return (
          <nav className="studio-steps" aria-label="Import steps">
            {labels.map((label, idx) => (
              <span key={label} className="studio-step-wrap inline-flex items-center gap-2">
                <span
                  className={
                    "studio-step" +
                    (idx === activeIdx ? " is-active" : stepDone[idx] && idx < activeIdx ? " is-done" : "")
                  }
                  aria-current={idx === activeIdx ? "step" : undefined}
                >
                  <span className="studio-step-num">{idx + 1}</span>
                  <span>{label}</span>
                </span>
                {idx < labels.length - 1 && <span className="studio-step-sep" aria-hidden="true" />}
              </span>
            ))}
          </nav>
        );
      })()}

      {/* Method 1: Create course from scratch */}
      {tab === "scratch" && (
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
              {(["objectives", "prerequisites", "tags", "deadline"] as const).map((t) => (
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
      )}

      {/* Methods 2 & 3: YouTube Playlist / Multiple Playlists & Individual Videos */}
      {tab !== "scratch" && (
        <div className="stack">
          {!youtube && !manualOpen && (
            <div role="alert" className="text-sm">
              Automatic YouTube metadata preview requires <code>YOUTUBE_API_KEY</code> on the
              server. Use <strong>Manual link entry</strong> below to add YouTube URLs directly.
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
                          module_id: destCourseId && destModuleId ? destModuleId : null,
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
                  toast.error(err instanceof Error ? err.message : "Could not add video.");
                } finally {
                  setImporting(false);
                }
              }}
            >
              <small>
                Saves a YouTube link directly without contacting YouTube. Supports watch, Shorts,
                live, embed, and youtu.be URLs.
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
              {!destCourseId && (
                <label>
                  Course title
                  <input name="course_title" required placeholder="e.g. Saved Talks" />
                </label>
              )}
              {!destModuleId && (
                <label>
                  Module title
                  <input name="module_title" required defaultValue="Lessons" />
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
                  <label>
                    YouTube playlist URL
                    <input
                      type="url"
                      value={playlistUrl}
                      onChange={(e) => {
                        setPlaylistUrl(e.target.value);
                        if (previewError) setPreviewError("");
                      }}
                      placeholder="https://www.youtube.com/playlist?list=..."
                    />
                  </label>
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
                      placeholder={"https://www.youtube.com/playlist?list=...\nhttps://www.youtube.com/playlist?list=..."}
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
                      placeholder={"https://youtu.be/...\nhttps://www.youtube.com/watch?v=..."}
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
                    {stats.unavailable > 0 ? ` · ${stats.unavailable} unavailable` : ""}
                    {stats.nonEmbeddable > 0 ? ` · ${stats.nonEmbeddable} watch on YouTube only` : ""}
                  </small>
                )}
              </div>

              {/* Partial-failure warnings from YouTube preview */}
              {warnings.length > 0 && (
                <div className="card stack" role="alert">
                  <div className="row">
                    <AlertTriangle className="amber shrink-0" />
                    <strong className="text-sm">Some items had warnings during preview</strong>
                  </div>
                  <div className="stack !gap-1 text-xs">
                    {warnings.map((w, i) => (
                      <div key={i}>{w}</div>
                    ))}
                  </div>
                </div>
              )}

              {/* Loaded preview content */}
              {videos.length > 0 && (
                <div className="stack">
                  {/* Playlist Summary Card(s) */}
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
                                p.unavailable_count > 0 && `${p.unavailable_count} unavailable`,
                                p.non_embeddable_count > 0 && `${p.non_embeddable_count} YouTube-only`,
                                mins(p.total_duration),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </small>
                            {p.description && (
                              <small className="line-clamp-2">{p.description}</small>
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
                      {creators.length > 5 ? ` and ${creators.length - 5} more` : ""}
                    </small>
                  )}

                  {/* Destination Course & Editable Metadata */}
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
                          <summary>Difficulty, category, cover & metadata</summary>
                          <div className="stack mt-3">
                            <div className="pair">
                              <label>
                                Difficulty
                                <select
                                  value={courseDifficulty}
                                  onChange={(e) => setCourseDifficulty(e.target.value)}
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
                                  onChange={(e) => setCourseCategory(e.target.value)}
                                />
                              </label>
                            </div>
                            <div className="grid grid-cols-4 gap-2">
                              {["Alpine", "Forest", "Dusk", "Slate"].map((t) => (
                                <label key={t} className={"cover " + t}>
                                  <input
                                    type="radio"
                                    name="import_cover"
                                    value={t}
                                    checked={courseCover === t}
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
                                  onChange={(e) => setCourseDeadline(e.target.value)}
                                />
                              </label>
                            </div>
                            <label>
                              Objectives
                              <input
                                value={courseObjectives}
                                onChange={(e) => setCourseObjectives(e.target.value)}
                              />
                            </label>
                            <label>
                              Prerequisites
                              <input
                                value={coursePrerequisites}
                                onChange={(e) => setCoursePrerequisites(e.target.value)}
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
                          variant={playlistOrg === "single" ? "default" : "secondary"}
                          onClick={() => setPlaylistOrg("single")}
                        >
                          One module for all selected
                        </Button>
                        <Button
                          type="button"
                          variant={playlistOrg === "multi" ? "default" : "secondary"}
                          onClick={() => setPlaylistOrg("multi")}
                        >
                          Divide into multiple modules
                        </Button>
                      </div>
                    ) : (
                      <div className="row wrap">
                        <Button
                          type="button"
                          variant={multiOrg === "per_playlist" ? "default" : "secondary"}
                          onClick={() => setMultiOrg("per_playlist")}
                        >
                          One module per playlist
                        </Button>
                        <Button
                          type="button"
                          variant={multiOrg === "single" ? "default" : "secondary"}
                          onClick={() => setMultiOrg("single")}
                        >
                          All into one module
                        </Button>
                        <Button
                          type="button"
                          variant={multiOrg === "custom" ? "default" : "secondary"}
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
                            (n, i) => (videos[i]?.playlist_id === p.id ? n + videos[i].duration : n),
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
                              {playlistDetails.length ? "Additional videos" : "Selected videos"}
                            </span>
                            <small className="tabular shrink-0">
                              {[...selectedSet].filter((i) => videos[i]?.source_type === "video").length} selected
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
                            <Button type="button" variant="secondary" onClick={splitIntoNModules}>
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
                            <Button type="button" variant="secondary" onClick={splitByChunkSize}>
                              Videos / module
                            </Button>
                          </div>
                          <span className="grow" />
                          <Button type="button" variant="secondary" onClick={addModule}>
                            <Plus />
                            Add module
                          </Button>
                        </div>

                        {/* Assign whole playlists to a module in multi-custom mode */}
                        {tab === "multi" && multiOrg === "custom" && playlistDetails.length > 0 && (
                          <div className="stack !gap-2">
                            <small>Assign each playlist to a module (combine multiple playlists into one module):</small>
                            {playlistDetails.map((p) => (
                              <div key={p.id} className="row wrap">
                                <span className="truncate grow text-sm">{p.title}</span>
                                <select
                                  className="!w-56 !py-1 !text-xs"
                                  aria-label={`Target module for ${p.title}`}
                                  value={playlistModuleMap[p.id] || modules[0]?.id || ""}
                                  onChange={(e) => assignPlaylistToModule(p.id, e.target.value)}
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
                            const st = plannedModuleStats.get(m.id) || { count: 0, duration: 0 };
                            return (
                              <div key={m.id} className="module stack !gap-2">
                                <div className="row !gap-1">
                                  <input
                                    aria-label={`Module ${idx + 1} title`}
                                    className="!py-1 !text-xs font-medium"
                                    value={m.title}
                                    onChange={(e) => renameModule(m.id, e.target.value)}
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
                                  {st.count} video{st.count === 1 ? "" : "s"} · {time(st.duration)}
                                </small>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Video Selection, Search, Filter & Bulk Actions */}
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
                        onChange={(e) => setVideoFilter(e.target.value as VideoFilter)}
                      >
                        <option value="all">All ({stats.total})</option>
                        <option value="selected">Selected ({stats.selectedCount})</option>
                        <option value="available">Available ({stats.available})</option>
                        <option value="unavailable">Unavailable ({stats.unavailable})</option>
                        <option value="non_embeddable">YouTube only ({stats.nonEmbeddable})</option>
                        <option value="duplicates">Duplicates ({stats.duplicates})</option>
                      </select>
                      <span className="tabular text-sm font-medium shrink-0">
                        {stats.selectedCount} selected · {time(stats.selectedDuration)}
                      </span>
                    </div>

                    <div className="row wrap text-xs">
                      <Button type="button" variant="secondary" onClick={selectAllMatching}>
                        Select matching ({filteredIndices.filter((i) => videos[i].available).length})
                      </Button>
                      <Button type="button" variant="ghost" onClick={deselectAll}>
                        Deselect all
                      </Button>
                      {stats.duplicates > 0 && (
                        <Button type="button" variant="ghost" onClick={excludeDuplicates}>
                          Skip duplicates
                        </Button>
                      )}
                      {stats.nonEmbeddable > 0 && (
                        <Button type="button" variant="ghost" onClick={excludeNonEmbeddable}>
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
                        <Button type="button" variant="ghost" onClick={() => applyRange("select")}>
                          Check
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => applyRange("deselect")}>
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
                            onClick={() => assignAllSelectedToModule(bulkModuleId || modules[0].id)}
                          >
                            Assign all selected
                          </Button>
                        </div>
                      )}

                    <VirtualVideoList
                      indices={filteredIndices}
                      videos={videos}
                      selectedSet={selectedSet}
                      existingIds={existingVideoIds}
                      showModuleSelect={
                        (tab === "playlist" && playlistOrg === "multi") ||
                        (tab === "multi" && multiOrg === "custom")
                      }
                      modules={modules}
                      videoModuleMap={videoModuleMap}
                      showSourcePlaylist={tab === "multi" && playlistDetails.length > 1}
                      onToggle={toggleVideo}
                      onAssignModule={(idx, mid) =>
                        setVideoModuleMap((prev) => ({ ...prev, [idx]: mid }))
                      }
                    />
                  </div>

                  {/* Progress Indicator during batch Firestore writes */}
                  {importing && progress && (
                    <div className="card stack !gap-2" role="status" aria-live="polite">
                      <div className="row">
                        <span className="text-sm font-medium grow">{progress.message}</span>
                        <small className="tabular">
                          {progress.total > 0
                            ? `${Math.round((progress.completed / progress.total) * 100)}%`
                            : "0%"}
                        </small>
                      </div>
                      <progress
                        value={progress.completed}
                        max={Math.max(1, progress.total)}
                        aria-label="Import progress"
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

                  {/* Confirm button */}
                  <div className="row wrap">
                    <small className="grow tabular">
                      Ready to import {stats.selectedCount} video{stats.selectedCount === 1 ? "" : "s"} (
                      {mins(stats.selectedDuration)})
                      {isMultiModuleActive
                        ? ` into ${
                            tab === "multi" && multiOrg === "per_playlist"
                              ? playlistDetails.length + (videos.some((v) => v.source_type === "video") ? 1 : 0)
                              : modules.filter((m) => (plannedModuleStats.get(m.id)?.count || 0) > 0).length
                          } module(s)`
                        : ""}
                    </small>
                    <Button
                      type="button"
                      disabled={importing || !stats.selectedCount || (!destCourseId && !courseTitle.trim())}
                      onClick={handleImportSubmit}
                    >
                      {importing
                        ? "Importing…"
                        : destCourseId
                          ? `Add ${stats.selectedCount} lessons`
                          : `Create course (${stats.selectedCount} lessons)`}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
