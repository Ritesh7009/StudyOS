import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch(
  process.env.CI ? {} : { channel: "chrome" },
);
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(10000);
  const origin = "http://localhost:5173";
  for (const path of [
    "/health/live",
    "/health/ready",
    "/openapi.json",
    "/manifest.webmanifest",
  ]) {
    const r = await p.request.get(origin + path);
    if (!r.ok()) throw Error(path + " " + r.status());
    console.log(path, r.status());
  }
  await p.goto(origin + "/notes");
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await p.getByRole("button", { name: "Explore demo workspace" }).click();
  await p.getByRole("button", { name: "New note" }).click();
  await p.getByPlaceholder("Note title").fill("PWA smoke check");
  await p.getByLabel("Note content").fill("My note");
  await p.getByRole("button", { name: "Save note" }).click();
  await p.getByRole("button", { name: "Save for offline use" }).click();
  await context.setOffline(true);
  await p.reload();
  const draft = p.getByRole("textbox", { name: "PWA smoke check" });
  await expect(draft).toHaveValue("My note");
  await draft.fill("Updated offline");
  await context.setOffline(false);
  await expect(p.getByText("Updated offline")).toBeVisible();
  await p.getByRole("button", { name: "Toggle navigation" }).click();
  p.once("dialog", (d) => d.accept());
  await p.getByRole("button", { name: "Sign out" }).click();
  await expect(p.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(
    await p.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.startsWith("note:")),
    ),
  ).toEqual([]);
  console.log(
    "Production shell, demo session, offline reload, sync and logout passed",
  );
} finally {
  await browser.close();
}
