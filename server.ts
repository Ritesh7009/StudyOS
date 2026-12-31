import { compressedAssets } from "./server/staticAssets.ts";
import pkg from "./package.json" with { type: "json" };
import { accountRoutes } from "./server/accounts.ts";
import { feedbackRoutes, isFeedbackConfigured, readFeedbackConfig } from "./server/feedback.ts";
import { getAuth } from "firebase-admin/auth";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { Request, Response, NextFunction } from "express";

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.CURRIO_TEST === "1" ? "127.0.0.1" : process.env.HOST || "0.0.0.0";
const YOUTUBE_API_KEY = (process.env.YOUTUBE_API_KEY || "").trim();

const firebaseConfigPath = path.resolve(process.cwd(), "firebase-applet-config.json");
const emulator = process.env.CURRIO_TEST === "1";
if (emulator && (process.env.FIREBASE_AUTH_EMULATOR_HOST !== "127.0.0.1:9099" ||
    process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8089")) throw new Error("Missing local emulators");
if (!emulator && (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.FIRESTORE_EMULATOR_HOST))
  throw new Error("Emulator variables require explicit test mode");
let FIREBASE_PROJECT_ID: string | undefined;
let databaseId: string | undefined;
if (emulator) {
  FIREBASE_PROJECT_ID = "demo-currio";
  databaseId = "(default)";
} else {
  let config: { projectId?: string; firestoreDatabaseId?: string };
  try {
    config = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8")) as {
      projectId?: string;
      firestoreDatabaseId?: string;
    };
  } catch (err) {
    throw new Error(
      `Failed to load firebase-applet-config.json: ${err instanceof Error ? err.message : "invalid JSON"}`,
    );
  }
  FIREBASE_PROJECT_ID = config.projectId;
  databaseId = config.firestoreDatabaseId;
}
if (!databaseId || !FIREBASE_PROJECT_ID) throw new Error("Firebase configuration missing");

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const MAX_RATE_BUCKETS = 5_000;
const RATE_WINDOW_MS = 60_000;
const rateHits = new Map<string, number[]>();

function pruneRateHits(now = Date.now(), windowMs = RATE_WINDOW_MS) {
  for (const [key, timestamps] of rateHits) {
    const fresh = timestamps.filter((t) => now - t < windowMs);
    if (fresh.length === 0) rateHits.delete(key);
    else if (fresh.length !== timestamps.length) rateHits.set(key, fresh);
  }
}

const ratePruneTimer = setInterval(() => pruneRateHits(), 5 * 60_000);
ratePruneTimer.unref?.();

function checkRateLimit(bucket: string, limit: number, windowMs = RATE_WINDOW_MS) {
  const now = Date.now();
  const list = (rateHits.get(bucket) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    throw new HttpError(429, "Too many requests. Please wait a moment and try again.");
  }
  if (!rateHits.has(bucket) && rateHits.size >= MAX_RATE_BUCKETS) {
    pruneRateHits(now, windowMs);
    if (rateHits.size >= MAX_RATE_BUCKETS) {
      const oldest = rateHits.keys().next().value;
      if (oldest !== undefined) rateHits.delete(oldest);
    }
  }
  list.push(now);
  rateHits.set(bucket, list);
}

function safeHttpsThumbnail(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1000) return "";
  try {
    const u = new URL(trimmed);
    return u.protocol === "https:" ? u.toString() : "";
  } catch {
    return "";
  }
}

type AuthedRequest = Request & { firebaseUid?: string; firebaseEmail?: string; emailVerified?: boolean };

async function requireFirebaseAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      throw new HttpError(401, "Sign in to continue.");
    }
    const verified = await getAuth().verifyIdToken(header.slice(7).trim())
      .catch(() => {throw new HttpError(401, "Sign in again to continue.");});
    req.firebaseUid = verified.uid;
    req.firebaseEmail = typeof verified.email === "string" ? verified.email : undefined;
    req.emailVerified = Boolean(verified.email_verified);
    next();
  } catch (err) {
    next(err);
  }
}

function parseYouTubeUrl(url: string, playlist = false): string {
  try {
    const parts = new URL(url.trim());
    const allowed = new Set([
      "youtu.be",
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
    ]);
    if ((parts.protocol === "http:" || parts.protocol === "https:") && allowed.has(parts.hostname)) {
      const segs = parts.pathname.replace(/^\/+|\/+$/g, "").split("/");
      let key = parts.searchParams.get(playlist ? "list" : "v") || "";
      if (!playlist) {
        if (parts.hostname === "youtu.be") key = segs[0] || "";
        else if (["embed", "shorts", "live"].includes(segs[0]) && segs.length === 2) key = segs[1] || "";
        else if (segs.join("/") !== "watch") key = "";
      }
      if ((playlist ? /^[\w-]{10,120}$/ : /^[\w-]{11}$/).test(key)) return key;
    }
  } catch {
    // ignore
  }
  throw new HttpError(422, `Enter a valid YouTube ${playlist ? "playlist" : "video"} URL.`);
}

function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  return (
    Number(m[1] || 0) * 86400 +
    Number(m[2] || 0) * 3600 +
    Number(m[3] || 0) * 60 +
    Number(m[4] || 0)
  );
}

function classifyYouTubeError(
  status: number,
  body: Record<string, unknown> | null,
  endpoint: string,
): HttpError {
  const errObj = (body?.error as Record<string, unknown>) || {};
  const errors = Array.isArray(errObj.errors)
    ? (errObj.errors as Array<Record<string, unknown>>)
    : [];
  const reason = String(errors[0]?.reason || "");
  const message = String(errObj.message || "").toLowerCase();

  if (
    reason === "quotaExceeded" ||
    reason === "dailyLimitExceeded" ||
    reason === "rateLimitExceeded" ||
    status === 429
  ) {
    return new HttpError(
      429,
      "YouTube API quota exceeded. Try again later or use Manual mode.",
    );
  }
  if (
    reason === "accessNotConfigured" ||
    message.includes("has not been used in project") ||
    message.includes("is disabled")
  ) {
    return new HttpError(
      503,
      "YouTube Data API v3 is not enabled for this API key's Google Cloud project.",
    );
  }
  if (
    reason === "keyInvalid" ||
    reason === "badRequest" && message.includes("api key") ||
    reason === "ipRefererBlocked" ||
    reason === "forbidden" && message.includes("api key") ||
    message.includes("api key not valid") ||
    message.includes("requests from referer") ||
    message.includes("are blocked")
  ) {
    return new HttpError(
      503,
      "YouTube API key is invalid or restricted for YouTube Data API v3.",
    );
  }
  if (
    status === 404 ||
    reason === "playlistNotFound" ||
    reason === "playlistItemsNotAccessible"
  ) {
    return new HttpError(
      404,
      endpoint.includes("playlist")
        ? "Playlist not found or private. Confirm the playlist is public or unlisted."
        : "Video not found or private.",
    );
  }
  if (status === 403) {
    return new HttpError(
      503,
      "YouTube denied access. Verify API key permissions, quota, or playlist privacy. Manual mode is available.",
    );
  }
  return new HttpError(422, "YouTube could not find this public resource.");
}

async function fetchYouTubeApi(endpoint: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params);
  let lastTimedOut = false;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${qs}`, {
        headers: { "X-Goog-Api-Key": YOUTUBE_API_KEY },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return (await res.json()) as Record<string, unknown>;
      if (res.status < 500) {
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        throw classifyYouTubeError(res.status, body, endpoint);
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
      const name = err instanceof Error ? err.name : "";
      if (name === "TimeoutError" || name === "AbortError") lastTimedOut = true;
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
  if (lastTimedOut) {
    throw new HttpError(504, "Network request to YouTube timed out. Please retry.");
  }
  throw new HttpError(502, "Server unavailable while reaching YouTube. Try again later or use manual mode.");
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (process.env.NODE_ENV === "production" && req.secure) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  next();
});
app.use(express.json({ limit: "256kb" }));

app.get("/health/live", (_req, res) => res.json({ ok: true }));
app.get("/health/ready", async (_req, res) =>
  res.set("Cache-Control", "no-store").json({
    ok: true,
    mode: "firebase-client-sdk",
    version: pkg.version,
    build: /^[a-f0-9]{7,40}$/i.test(process.env.BUILD_SHA ?? "") ? process.env.BUILD_SHA : undefined,
    firebase_project_configured: Boolean(FIREBASE_PROJECT_ID),
    deletion_enabled: await erasureReady(),
    youtube_configured: Boolean(YOUTUBE_API_KEY),
    feedback_enabled: isFeedbackConfigured(readFeedbackConfig()),
  }),
);

const api = express.Router();
api.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  if (req.method === "OPTIONS") {
    res.setHeader("Allow", "GET, HEAD, POST, DELETE, OPTIONS");
    res.sendStatus(204);
    return;
  }
  const origin = req.get("origin");
  if (!["GET", "HEAD"].includes(req.method) && (
    req.headers["x-studyos"] !== "1" ||
    (origin && origin !== req.protocol + "://" + req.get("host")) ||
    req.get("sec-fetch-site") === "cross-site"
  )) {
    return next(new HttpError(403, "Request origin rejected."));
  }
  next();
});
const erasureReady = accountRoutes(api, FIREBASE_PROJECT_ID, databaseId);
api.use(requireFirebaseAuth);
feedbackRoutes(api);

type PlaylistDetail = {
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

type VideoMeta = {
  title: string;
  creator: string;
  duration: number;
  embeddable: boolean;
  thumbnail: string;
};

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= items.length) break;
        results[i] = await worker(items[i], i);
      }
    }),
  );
  return results;
}

async function fetchPlaylistEntries(key: string): Promise<{
  meta: PlaylistDetail;
  videoIds: string[];
}> {
  const metaRes = await fetchYouTubeApi("playlists", { part: "snippet", id: key });
  const items = (metaRes.items as Array<Record<string, unknown>>) || [];
  if (!items.length) {
    throw new HttpError(404, `Playlist ${key} is private or unavailable.`);
  }
  const sn = (items[0].snippet as Record<string, unknown>) || {};
  const th = (sn.thumbnails as Record<string, Record<string, string>>) || {};
  const playlistTitle = String(sn.title ?? "").trim() || `Playlist ${key}`;
  const description = String(sn.description ?? "").trim().slice(0, 2000);
  const creator = String(sn.channelTitle ?? "").trim();
  const thumbnail = safeHttpsThumbnail(th.high?.url || th.medium?.url || th.default?.url || "");

  const videoIds: string[] = [];
  let pageToken: string | undefined;
  const seenTokens = new Set<string>();
  let partialWarning = "";

  while (true) {
    const params: Record<string, string> = {
      part: "contentDetails",
      playlistId: key,
      maxResults: "50",
    };
    if (pageToken) params.pageToken = pageToken;
    try {
      const page = await fetchYouTubeApi("playlistItems", params);
      for (const item of ((page.items as Array<Record<string, unknown>>) || [])) {
        const vid = String((item.contentDetails as Record<string, unknown>)?.videoId ?? "").trim();
        if (vid) videoIds.push(vid);
      }
      const nextTok = page.nextPageToken ? String(page.nextPageToken) : "";
      if (!nextTok) break;
      if (seenTokens.has(nextTok) || seenTokens.size >= 99) {
        partialWarning = "Playlist exceeded 5,000 videos; loaded the first 5,000 entries.";
        break;
      }
      seenTokens.add(nextTok);
      pageToken = nextTok;
    } catch (err) {
      if (videoIds.length === 0) throw err;
      partialWarning =
        err instanceof Error
          ? `Loaded first ${videoIds.length} videos before hitting an error: ${err.message}`
          : `Loaded first ${videoIds.length} videos before pagination stopped.`;
      break;
    }
  }

  return {
    meta: {
      id: key,
      title: playlistTitle,
      description,
      creator,
      thumbnail,
      item_count: videoIds.length,
      available_count: 0,
      unavailable_count: 0,
      non_embeddable_count: 0,
      total_duration: 0,
      ...(partialWarning ? { warning: partialWarning } : {}),
    },
    videoIds,
  };
}

async function handleYouTubePreview(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    checkRateLimit(`yt:${req.firebaseUid || req.ip}`, 30);
    if (!YOUTUBE_API_KEY) {
      throw new HttpError(503, "YouTube API key missing. Use manual video entry.");
    }

    const isUnified = req.path.endsWith("/youtube/preview");
    const isPlaylistOnly = req.path.includes("/playlists/");

    let rawPlaylistUrls: string[] = [];
    let rawVideoUrls: string[] = [];

    if (isUnified) {
      rawPlaylistUrls = (Array.isArray(req.body?.playlist_urls) ? req.body.playlist_urls : [])
        .map((u: unknown) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean);
      rawVideoUrls = (Array.isArray(req.body?.video_urls) ? req.body.video_urls : [])
        .map((u: unknown) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean);
      if (!rawPlaylistUrls.length && !rawVideoUrls.length) {
        throw new HttpError(422, "Provide at least one playlist or video URL.");
      }
    } else {
      const rawUrls = (Array.isArray(req.body?.urls) ? req.body.urls : [])
        .map((u: unknown) => (typeof u === "string" ? u.trim() : ""))
        .filter(Boolean);
      if (!rawUrls.length) throw new HttpError(422, "Provide at least one URL.");
      if (isPlaylistOnly) rawPlaylistUrls = rawUrls;
      else rawVideoUrls = rawUrls;
    }

    const warnings: string[] = [];
    const playlistDetails: PlaylistDetail[] = [];
    const rawEntries: Array<{
      video_id: string;
      source_type: "playlist" | "video";
      playlist_id: string | null;
      playlist_title: string;
      source_index: number;
    }> = [];

    let firstError: unknown = null;

    if (rawPlaylistUrls.length) {
      const playlistKeys: string[] = [];
      const seenKeys = new Set<string>();
      for (const u of rawPlaylistUrls.slice(0, 20)) {
        try {
          const key = parseYouTubeUrl(u, true);
          if (!seenKeys.has(key)) {
            seenKeys.add(key);
            playlistKeys.push(key);
          }
        } catch (err) {
          if (!firstError) firstError = err;
          warnings.push(
            err instanceof Error ? `${err.message} (${u})` : `Invalid playlist URL: ${u}`,
          );
        }
      }

      if (rawPlaylistUrls.length > 20) {
        warnings.push("Only the first 20 playlists were processed in this preview.");
      }

      for (const key of playlistKeys) {
        try {
          const { meta, videoIds } = await fetchPlaylistEntries(key);
          playlistDetails.push(meta);
          if (meta.warning) warnings.push(`${meta.title}: ${meta.warning}`);
          videoIds.forEach((vid, idx) => {
            rawEntries.push({
              video_id: vid,
              source_type: "playlist",
              playlist_id: key,
              playlist_title: meta.title,
              source_index: idx,
            });
          });
        } catch (err) {
          if (!firstError) firstError = err;
          warnings.push(
            err instanceof Error ? err.message : `Could not load playlist ${key}.`,
          );
        }
      }
    }

    if (rawVideoUrls.length) {
      rawVideoUrls.slice(0, 100).forEach((u, idx) => {
        try {
          const vid = parseYouTubeUrl(u, false);
          rawEntries.push({
            video_id: vid,
            source_type: "video",
            playlist_id: null,
            playlist_title: "",
            source_index: idx,
          });
        } catch (err) {
          if (!firstError) firstError = err;
          warnings.push(
            err instanceof Error ? `${err.message} (${u})` : `Invalid video URL: ${u}`,
          );
        }
      });
      if (rawVideoUrls.length > 100) {
        warnings.push("Only the first 100 individual video URLs were processed in this preview.");
      }
    }

    if (!playlistDetails.length && !rawEntries.length && firstError) {
      throw firstError;
    }

    // Batch fetch video metadata with bounded concurrency and partial-failure tolerance.
    const uniqueIds = [...new Set(rawEntries.map((e) => e.video_id))];
    const chunks: string[][] = [];
    for (let i = 0; i < uniqueIds.length; i += 50) {
      chunks.push(uniqueIds.slice(i, i + 50));
    }

    const details = new Map<string, VideoMeta>();
    const chunkErrors: string[] = [];

    await runWithConcurrency(chunks, 4, async (chunk, idx) => {
      try {
        const page = await fetchYouTubeApi("videos", {
          part: "snippet,status,contentDetails",
          id: chunk.join(","),
        });
        for (const item of ((page.items as Array<Record<string, unknown>>) || [])) {
          const st = (item.status as Record<string, unknown>) || {};
          if (st.privacyStatus === "private") continue;
          const sn = (item.snippet as Record<string, unknown>) || {};
          const cd = (item.contentDetails as Record<string, unknown>) || {};
          const th = (sn.thumbnails as Record<string, Record<string, string>>) || {};
          details.set(String(item.id), {
            title: String(sn.title ?? ""),
            creator: String(sn.channelTitle ?? ""),
            duration: parseIsoDuration(String(cd.duration ?? "")),
            embeddable: st.embeddable !== false,
            thumbnail: safeHttpsThumbnail(th.medium?.url || th.default?.url || ""),
          });
        }
      } catch (err) {
        // Re-throw fatal quota/key errors immediately if we have zero data; otherwise record warning.
        if (err instanceof HttpError && (err.status === 429 || err.status === 503)) {
          throw err;
        }
        chunkErrors.push(
          `Video batch ${idx + 1}/${chunks.length} failed: ${
            err instanceof Error ? err.message : "unknown error"
          }`,
        );
      }
    });

    if (chunkErrors.length) {
      warnings.push(...chunkErrors.slice(0, 5));
      if (chunkErrors.length > 5) {
        warnings.push(`${chunkErrors.length - 5} additional metadata batches failed.`);
      }
    }

    const detailByPlaylistId = new Map(playlistDetails.map((p) => [p.id, p]));
    const firstSeenIndex = new Map<string, number>();

    const rows = rawEntries.map((entry, rowIdx) => {
      const d = details.get(entry.video_id);
      const isDuplicate = firstSeenIndex.has(entry.video_id);
      const duplicateOf = isDuplicate ? firstSeenIndex.get(entry.video_id)! : null;
      if (!isDuplicate) firstSeenIndex.set(entry.video_id, rowIdx);

      if (entry.playlist_id) {
        const pd = detailByPlaylistId.get(entry.playlist_id);
        if (pd) {
          if (d) {
            pd.available_count += 1;
            pd.total_duration += d.duration;
            if (!d.embeddable) pd.non_embeddable_count += 1;
          } else {
            pd.unavailable_count += 1;
          }
        }
      }

      return {
        video_id: entry.video_id,
        duplicate: isDuplicate,
        duplicate_of_index: duplicateOf,
        available: Boolean(d),
        source_type: entry.source_type,
        playlist_id: entry.playlist_id,
        playlist_title: entry.playlist_title,
        source_index: entry.source_index,
        ...(d || { title: "", creator: "", duration: 0, embeddable: true, thumbnail: "" }),
      };
    });

    const playlistTitles = playlistDetails.map((p) => p.title);
    const title =
      playlistTitles.length === 1 && !rawVideoUrls.length
        ? playlistTitles[0]
        : playlistTitles.length === 1
          ? `${playlistTitles[0]} + videos`
          : playlistTitles.length > 1
            ? `${playlistTitles[0]} + ${playlistTitles.length - 1} more`
            : rows.find((r) => r.available)?.title || "";

    const totalDuration = rows.reduce((n, r) => n + (r.available && !r.duplicate ? r.duration : 0), 0);
    const creators = [...new Set(rows.filter((r) => r.available && r.creator).map((r) => r.creator))];

    res.json({
      title,
      description: playlistDetails.length === 1 ? playlistDetails[0].description : "",
      creator: playlistDetails.length === 1 ? playlistDetails[0].creator : creators.slice(0, 3).join(", "),
      creators,
      thumbnail:
        playlistDetails.length >= 1
          ? playlistDetails[0].thumbnail || rows.find((r) => r.available && r.thumbnail)?.thumbnail || ""
          : rows.find((r) => r.available && r.thumbnail)?.thumbnail || "",
      total_duration: totalDuration,
      items: rows,
      warnings,
      playlists: playlistTitles,
      playlist_details: playlistDetails,
    });
  } catch (err) {
    next(err);
  }
}

api.post("/youtube/preview", handleYouTubePreview);
api.post("/youtube/videos/preview", handleYouTubePreview);
api.post("/youtube/playlists/preview", handleYouTubePreview);

app.use("/api/v1", api);

app.use((err: unknown, req: Request, res: Response, next: NextFunction): void => {
  if (req.path.startsWith("/api/")) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    if (err && typeof err === "object" && "type" in err) {
      if (err.type === "entity.too.large") {
        res.status(413).json({ detail: "Request is too large." });
        return;
      }
      if (err.type === "entity.parse.failed") {
        res.status(400).json({ detail: "Invalid JSON request." });
        return;
      }
    }
    console.error("[Currio Proxy Error] Unexpected request failure.");
    res.status(500).json({ detail: "Unexpected server error." });
    return;
  }
  next(err);
});

async function start() {
  const distDir = path.resolve(process.cwd(), emulator ? "dist-test" : "dist");
  const useProdStatic = process.env.NODE_ENV === "production" && fs.existsSync(distDir);
  if (process.env.NODE_ENV === "production" && !useProdStatic) throw new Error("Build dist first");
  if (useProdStatic) {
    app.use(compressedAssets(distDir));
    app.use(express.static(distDir, {
      setHeaders(res, file) {
        const relative = path.relative(distDir, file).split(path.sep).join("/");
        // Only content-hashed build assets are safe to cache indefinitely.
        const hashed = /^assets\/.+-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(relative);
        res.setHeader("Cache-Control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
      },
    }));
    app.use((req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ detail: "Not found." });
        return;
      }
      if (req.method !== "GET" && req.method !== "HEAD" || /^\/(assets|health|api)(\/|$)/.test(req.path)) {
        res.setHeader("Cache-Control", "no-store");
        res.sendStatus(404);
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer } = await import("vite");
    const vite = await createServer({
      server: { middlewareMode: true, host: HOST, port: PORT, hmr: false, ws: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }
  const server = app.listen(PORT, HOST, () => {
    console.log(`Currio running at http://${HOST}:${PORT}`);
  });
  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    clearInterval(ratePruneTimer);
    server.close(() => process.exit(0));
    server.closeIdleConnections?.();
    setTimeout(() => {
      server.closeAllConnections?.();
      process.exit(1);
    }, 10_000).unref?.();
  };
  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
}

void start();
