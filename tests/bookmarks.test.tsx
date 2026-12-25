import React from "react";
import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";

test("Bookmarks renders pending, failed, empty and populated queries", async () => {
  process.env.CURRIO_TEST = "1";
  const { qc } = await import("../src/services/api");
  const { Bookmarks } = await import("../src/features/resources/Resources");
  // Zustand SSR uses its initial (unsigned) state. Seed this query without network activity.
  qc.setDefaultOptions({
    queries: { retry: false, retryOnMount: false, refetchOnMount: false },
  });
  const queryKey = ["bookmarks", undefined];
  const render = () =>
    renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <MemoryRouter>
          <Bookmarks />
        </MemoryRouter>
      </QueryClientProvider>,
    );
  assert.match(render(), /role="status"/);
  await assert.rejects(
    qc.fetchQuery({
      queryKey,
      queryFn: async () => {
        throw new Error("Offline");
      },
    }),
  );
  assert.match(render(), /role="alert".*Offline.*Retry/);
  qc.setQueryData(queryKey, []);
  assert.match(render(), /Bookmark a lesson/);
  qc.setQueryData(queryKey, [
    { id: "b", title: "Lesson", course_id: "course", lesson_id: "lesson" },
  ]);
  assert.ok(render().includes("/courses/course/learn/lesson"));
  qc.clear();
});
