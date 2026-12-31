import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import type { RequestHandler } from "express";

// A fixed map of immutable build outputs, never arbitrary request paths or API data.
// Compress once at boot. Range requests and uncompressed clients use express.static.
export function compressedAssets(dist: string): RequestHandler {
  const assets = join(dist, "assets");
  const compressed = new Map<string, Buffer>();
  for (const name of readdirSync(assets)) {
    if (!/-[\w-]{8,}\.(js|css)$/.test(name)) continue;
    const bytes = readFileSync(join(assets, name));
    if (bytes.length >= 1024) compressed.set("/assets/" + name, gzipSync(bytes));
  }
  return (req, res, next) => {
    const bytes = compressed.get(req.path);
    if (!bytes || !["GET", "HEAD"].includes(req.method)) return next();
    res.vary("Accept-Encoding");
    if (req.headers.range || req.acceptsEncodings("gzip", "identity") !== "gzip") return next();
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    res.type(req.path.endsWith(".css") ? "css" : "js");
    res.set("Content-Encoding", "gzip").send(bytes);
  };
}
