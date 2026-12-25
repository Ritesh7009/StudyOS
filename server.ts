import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import type { Request, Response, NextFunction } from "express";

const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";
const YOUTUBE_API_KEY = (process.env.YOUTUBE_API_KEY || "").trim();

const firebaseConfigPath = path.resolve(process.cwd(), "firebase-applet-config.json");
let FIREBASE_PROJECT_ID = (process.env.FIREBASE_PROJECT_ID || "").trim();
if (!FIREBASE_PROJECT_ID && fs.existsSync(firebaseConfigPath)) {
  try {
    const cfg = JSON.parse(fs.readFileSync(firebaseConfigPath, "utf8")) as {
      projectId?: string;
    };
    FIREBASE_PROJECT_ID = String(cfg.projectId || "").trim();
  } catch {
    FIREBASE_PROJECT_ID = "";
  }
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const rateHits = new Map<string, number[]>();
function checkRateLimit(bucket: string, limit: number, windowMs = 60_000) {
  const now = Date.now();
  const list = (rateHits.get(bucket) || []).filter((t) => now - t < windowMs);
  if (list.length >= limit) {
    throw new HttpError(429, "Too many requests. Please wait a moment and try again.");
  }
  list.push(now);
  rateHits.set(bucket, list);
}

// Verify Firebase ID tokens using Google's public x509 certs (zero IAM or service account key needed).
const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const res = await fetch(CERTS_URL, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new HttpError(503, "Unable to verify authentication token right now.");
  const maxAgeMatch = /max-age=(\d+)/i.exec(res.headers.get("cache-control") || "");
  const ttlMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpireAt = Date.now() + Math.max(60_000, ttlMs);
  return cachedCerts;
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

async function verifyFirebaseIdToken(token: string): Promise<{ uid: string; emailVerified: boolean }> {
  if (!FIREBASE_PROJECT_ID) {
    throw new HttpError(503, "Firebase project ID is not configured.");
  }
  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "Invalid authentication token.");
  const [headerB64, payloadB64, sigB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email_verified?: boolean;
  }>(payloadB64);

  if (!header || !payload || header.alg !== "RS256" || !header.kid) {
    throw new HttpError(401, "Invalid authentication token header.");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== FIREBASE_PROJECT_ID ||
    payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
    typeof payload.sub !== "string" ||
    !payload.sub ||
    typeof payload.exp !== "number" ||
    payload.exp <= nowSec ||
    typeof payload.iat !== "number" ||
    payload.iat > nowSec + 300
  ) {
    throw new HttpError(401, "Authentication token expired or invalid.");
  }

  const certs = await getGoogleCerts();
  const certPem = certs[header.kid];
  if (!certPem) throw new HttpError(401, "Unknown token signing key.");

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const ok = verifier.verify(certPem, Buffer.from(sigB64, "base64url"));
  if (!ok) throw new HttpError(401, "Invalid token signature.");

  return { uid: payload.sub, emailVerified: Boolean(payload.email_verified) };
}

type AuthedRequest = Request & { firebaseUid?: string; emailVerified?: boolean };

async function requireFirebaseAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer ")) {
      throw new HttpError(401, "Sign in to continue.");
    }
    const verified = await verifyFirebaseIdToken(header.slice(7).trim());
    req.firebaseUid = verified.uid;
    req.emailVerified = verified.emailVerified;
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

async function fetchYouTubeApi(endpoint: string, params: Record<string, string>) {
  const qs = new URLSearchParams(params);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(`https://www.googleapis.com/youtube/v3/${endpoint}?${qs}`, {
        headers: { "X-Goog-Api-Key": YOUTUBE_API_KEY },
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return (await res.json()) as Record<string, unknown>;
      if (res.status < 500) {
        if (res.status === 403 || res.status === 429) {
          throw new HttpError(
            503,
            "YouTube denied access. Check quota, API key or playlist privacy. Manual mode is available.",
          );
        }
        throw new HttpError(422, "YouTube could not find this public resource.");
      }
    } catch (err) {
      if (err instanceof HttpError) throw err;
    }
    if (attempt < 2) await new Promise((r) => setTimeout(r, 250 * 2 ** attempt));
  }
  throw new HttpError(502, "YouTube is unavailable. Try again later or use manual mode.");
}

const app = express();
app.set("trust proxy", 1);
app.use(express.json({ limit: "256kb" }));

app.get("/health/live", (_req, res) => res.json({ ok: true }));
app.get("/health/ready", (_req, res) =>
  res.json({
    ok: true,
    mode: "firebase-client-sdk",
    firebase_project_configured: Boolean(FIREBASE_PROJECT_ID),
    youtube_configured: Boolean(YOUTUBE_API_KEY),
  }),
);

const api = express.Router();
api.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "HEAD", "OPTIONS"].includes(req.method) && req.headers["x-studyos"] !== "1") {
    return next(new HttpError(403, "Request origin rejected."));
  }
  next();
});
api.use(requireFirebaseAuth);

async function handleYouTubePreview(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    checkRateLimit(`yt:${req.firebaseUid || req.ip}`, 30);
    if (!YOUTUBE_API_KEY) {
      throw new HttpError(503, "YouTube API key missing. Use manual video entry.");
    }
    const urls = Array.isArray(req.body?.urls) ? (req.body.urls as string[]) : [];
    if (!urls.length) throw new HttpError(422, "Provide at least one URL.");
    const isPlaylist = req.path.includes("/playlists/");
    let title = "";
    let ids: string[] = [];

    if (isPlaylist) {
      const key = parseYouTubeUrl(urls[0], true);
      const meta = await fetchYouTubeApi("playlists", { part: "snippet", id: key });
      const items = (meta.items as Array<Record<string, unknown>>) || [];
      if (!items.length) throw new HttpError(404, "Playlist is private or unavailable.");
      title = String((items[0].snippet as Record<string, unknown>)?.title ?? "");
      let pageToken: string | undefined;
      const seenTokens = new Set<string>();
      while (true) {
        const params: Record<string, string> = {
          part: "contentDetails",
          playlistId: key,
          maxResults: "50",
        };
        if (pageToken) params.pageToken = pageToken;
        const page = await fetchYouTubeApi("playlistItems", params);
        for (const item of ((page.items as Array<Record<string, unknown>>) || [])) {
          const vid = String((item.contentDetails as Record<string, unknown>)?.videoId ?? "");
          if (vid) ids.push(vid);
        }
        const nextTok = page.nextPageToken ? String(page.nextPageToken) : "";
        if (!nextTok) break;
        if (seenTokens.has(nextTok) || seenTokens.size >= 99) {
          throw new HttpError(422, "Playlist exceeds 5,000 videos.");
        }
        seenTokens.add(nextTok);
        pageToken = nextTok;
      }
    } else {
      ids = urls.slice(0, 100).map((u) => parseYouTubeUrl(u, false));
    }

    const unique = [...new Set(ids)];
    const details = new Map<
      string,
      { title: string; creator: string; duration: number; embeddable: boolean; thumbnail: string }
    >();
    for (let i = 0; i < unique.length; i += 50) {
      const page = await fetchYouTubeApi("videos", {
        part: "snippet,status,contentDetails",
        id: unique.slice(i, i + 50).join(","),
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
          thumbnail: th.medium?.url || th.default?.url || "",
        });
      }
    }

    const seen = new Set<string>();
    const rows = ids.map((vid) => {
      const d = details.get(vid);
      const out = {
        video_id: vid,
        duplicate: seen.has(vid),
        available: Boolean(d),
        ...(d || { title: "", creator: "", duration: 0, embeddable: true, thumbnail: "" }),
      };
      seen.add(vid);
      return out;
    });
    res.json({ title, items: rows });
  } catch (err) {
    next(err);
  }
}

api.post("/youtube/videos/preview", handleYouTubePreview);
api.post("/youtube/playlists/preview", handleYouTubePreview);

app.use("/api/v1", api);

app.use((err: unknown, req: Request, res: Response, next: NextFunction): void => {
  if (req.path.startsWith("/api/")) {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Server error.";
    console.error("[StudyOS Proxy Error]", message);
    res.status(500).json({ detail: "Unexpected server error." });
    return;
  }
  next(err);
});

async function start() {
  const distDir = path.resolve(process.cwd(), "dist");
  const useProdStatic = process.env.NODE_ENV === "production" && fs.existsSync(distDir);
  if (useProdStatic) {
    app.use(express.static(distDir));
    app.use((req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ detail: "Not found." });
        return;
      }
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
  app.listen(PORT, HOST, () => {
    console.log(`StudyOS running at http://${HOST}:${PORT}`);
  });
}

void start();
