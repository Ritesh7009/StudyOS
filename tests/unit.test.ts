import { test } from "node:test";
import assert from "node:assert/strict";
import { recentLogin } from "../server/accounts.ts";
import { validateMcqOptions, validateSafeUrl } from "../src/lib/validation.ts";
import { latest, progress, type Full } from "../src/types/index.ts";
test("recent auth rejects stale, future and missing auth_time", () => {
  assert.ok(recentLogin(700, 1000000));
  for (const t of [699, 1001, NaN, Infinity])
    assert.equal(recentLogin(t, 1000000), false);
});
test("only the latest visited lesson overrides curriculum order", () => {
  const full = {
    modules: [
      {
        lessons: [
          { id: "1" },
          {
            id: "2",
            progress: {
              accessed: "2026-01-05",
              completed: "2026-01-05",
              seconds: 42,
            },
          },
          { id: "3", progress: { accessed: "2026-01-04" } },
        ],
      },
    ],
  } as Full;
  assert.equal(latest(full).id, "2");
  assert.equal(latest(full).progress?.seconds, 42);
  assert.equal(latest({ modules: [] } as unknown as Full), undefined);
  assert.equal(progress([]).percent, 0);
});
test("reject unsafe URLs and ambiguous answer choices", () => {
  assert.equal(validateSafeUrl("javascript:example").ok, false);
  assert.equal(validateSafeUrl("https://example.org").ok, true);
  assert.ok(validateMcqOptions("True\ntrue").error);
  assert.ok(
    validateMcqOptions(
      Array.from({ length: 11 }, (_, i) => String(i)).join("\n"),
    ).error,
  );
});
