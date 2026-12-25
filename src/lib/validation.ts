export type UrlCheck =
  | { ok: true; value: string }
  | { ok: false; error: string };

/**
 * Validates and normalizes external URLs for resources and lessons.
 * Permits only http:, https:, and mailto: protocols.
 */
export function validateSafeUrl(raw: string, required = true): UrlCheck {
  const trimmed = (raw || "").trim();
  if (!trimmed) {
    return required
      ? { ok: false, error: "URL is required." }
      : { ok: true, value: "" };
  }
  if (/^\s*(javascript|data|vbscript|file):/i.test(trimmed)) {
    return {
      ok: false,
      error: "Unsupported URL protocol. Use https://, http://, or mailto:.",
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:", "mailto:"].includes(parsed.protocol)) {
      return {
        ok: false,
        error: "Unsupported URL protocol. Use https://, http://, or mailto:.",
      };
    }
    return { ok: true, value: parsed.toString() };
  } catch {
    return {
      ok: false,
      error: "Enter a complete URL starting with https:// or http://.",
    };
  }
}

export function normalizeText(value: string | undefined | null): string {
  return (value ?? "").trim();
}

export function validateMcqOptions(rawLines: string): {
  options: string[];
  error: string | null;
} {
  const seen = new Set<string>();
  const options: string[] = [];
  for (const line of rawLines.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) {
      return {
        options,
        error: `Duplicate option “${trimmed}”. Every option must be distinct.`,
      };
    }
    seen.add(key);
    options.push(trimmed);
  }
  if (options.length < 2) {
    return { options, error: "Add at least two distinct answer options." };
  }
  return { options, error: null };
}

export function formatShortcutHint(): string {
  if (typeof navigator === "undefined") return "Ctrl+K";
  const isMac = /mac|iphone|ipad|ipod/i.test(
    navigator.platform || navigator.userAgent || "",
  );
  return isMac ? "⌘K" : "Ctrl+K";
}
