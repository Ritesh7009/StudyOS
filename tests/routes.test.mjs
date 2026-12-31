import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdirSync, readFileSync } from "node:fs";
test("production entry, deep links, assets, health, API boundaries and deletion gate", async (t) => {
  const proc = spawn(process.execPath, ["server.ts"], {
    env: {
      PATH: process.env.PATH,
      PORT: "4193",
      NODE_ENV: "production",
      HOST: "127.0.0.1",
    },
  });
  t.after(() => proc.kill());
  await Promise.race([
    once(proc.stdout, "data"),
    once(proc, "exit").then(() => {
      throw Error("server stopped");
    }),
  ]);
  const get = (path) => fetch("http://127.0.0.1:4193" + path);
  const entry = await get("/");
  assert.equal(entry.headers.get("cache-control"), "no-cache");
  const html = await entry.text();
  assert.match(html, /Currio/);
  assert.doesNotMatch(html, /firestore-.*\.js/);
  const welcome = await get("/welcome");
  assert.equal(welcome.status, 200);
  assert.equal(await welcome.text(), html);
  const deep = await get("/courses/demo/learn/current");
  assert.equal(deep.headers.get("cache-control"), "no-cache");
  assert.equal(await deep.text(), html);
  const asset = await get(html.match(/src="(\/assets\/index-.*?\.js)"/)[1]);
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get("cache-control"), /immutable/);
  assert.equal(asset.headers.get("content-encoding"), "gzip");
  assert.match(asset.headers.get("vary"), /Accept-Encoding/);
  const raw = await fetch(asset.url, { headers: { "Accept-Encoding": "identity" } });
  assert.equal(raw.headers.get("content-encoding"), null);
  assert.equal(await raw.text(), await asset.text());
  assert.ok(Number(asset.headers.get("content-length")) < Number(raw.headers.get("content-length")));
  assert.match((await get("/robots.txt")).headers.get("content-type"), /text\/plain/);
  const worker = await get("/sw.js");
  assert.equal(worker.status, 200);
  assert.equal(worker.headers.get("cache-control"), "no-cache");
  const manifest = await worker.text();
  for (const chunk of readdirSync("dist/assets").filter(name => name.endsWith(".js")))
    assert.ok(manifest.includes("assets/" + chunk), "Missing precache entry: " + chunk);
  const missing = await get("/assets/missing.js");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "no-store");
  assert.equal((await get("/health/live")).status, 200);
  assert.equal(
    (await (await get("/health/ready")).json()).deletion_enabled,
    false,
  );
  for (const path of ["/assets/missing.js", "/health/unknown"])
    assert.equal((await get(path)).status, 404);
  const info = await (await get("/health/ready")).json();
  assert.equal(info.version, JSON.parse(readFileSync("package.json", "utf8")).version);
  assert.equal(info.build, undefined);
  const crossSite = await fetch("http://127.0.0.1:4193/api/v1/feedback", {
    method: "POST", headers: { Origin: "https://example.test", "X-StudyOS": "1" },
  });
  assert.equal(crossSite.status, 403);
  for (const [body, status] of [["{private-content",400], ["x".repeat(262145),413]]) {
    const rejected = await fetch("http://127.0.0.1:4193/api/v1/feedback", {
      method: "POST", headers: { "Content-Type": "application/json", "X-StudyOS":"1" }, body,
    });
    assert.equal(rejected.status, status);
    assert.doesNotMatch(await rejected.text(), /private-content/);
  }
  const disabled = await fetch("http://127.0.0.1:4193/api/v1/account", {
    method: "DELETE",
    headers: { "X-StudyOS": "1" },
  });
  assert.equal(disabled.status, 503);
  assert.match((await disabled.json()).detail, /unavailable/);
  const anon = await get("/api/v1/youtube/preview");
  assert.equal(anon.status, 401);
  assert.match(anon.headers.get("content-type"), /json/);
});
