export function formatDurationMinutes(rawMinutes: number | null | undefined): string {
  if (rawMinutes == null || !Number.isFinite(rawMinutes)) return "0 min";
  const rounded = Math.round(rawMinutes);
  if (rounded <= 0) return "0 min";
  if (rounded < 60) return `${rounded} min`;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

export function formatDurationSeconds(rawSeconds: number | null | undefined): string {
  if (rawSeconds == null || !Number.isFinite(rawSeconds) || rawSeconds <= 0) return "0 min";
  return formatDurationMinutes(Math.ceil(rawSeconds / 60));
}

export function formatDays(rawDays: number | null | undefined): string {
  if (rawDays == null || !Number.isFinite(rawDays)) return "0 days";
  const safe = Math.max(0, Math.round(rawDays));
  return `${safe} ${safe === 1 ? "day" : "days"}`;
}

export function pluralize(
  count: number,
  singular: string,
  plural = `${singular}s`,
): string {
  const safe = Number.isFinite(count) ? count : 0;
  return `${safe} ${safe === 1 ? singular : plural}`;
}

export function clampProgressPercent(done: number, total: number): number {
  const safeTotal = Math.max(0, Number(total) || 0);
  if (safeTotal <= 0) return 0;
  const safeDone = Math.max(0, Math.min(safeTotal, Number(done) || 0));
  const raw = (100 * safeDone) / safeTotal;
  return Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 0;
}

export function formatProgressPercent(done: number, total: number): string {
  const pct = clampProgressPercent(done, total);
  if (pct <= 0) return "0%";
  if (pct < 1) return "<1%";
  if (pct >= 100) return "100%";
  return `${Math.round(pct)}%`;
}

export type AppErrorKind =
  | "offline"
  | "auth"
  | "permission"
  | "not_found"
  | "validation"
  | "server";

export type ClassifiedAppError = {
  kind: AppErrorKind;
  message: string;
  recovery: string;
  code?: string;
};

const SAFE_AUTH_CODES = new Set([
  "auth/id-token-expired",
  "auth/user-token-expired",
]);

function sanitizeErrorCode(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 64) return undefined;
  if (SAFE_AUTH_CODES.has(trimmed.toLowerCase())) return trimmed;
  if (/https?:\/\/|\/users\/|token|secret|password/i.test(trimmed)) return undefined;
  return /^[a-z0-9/_:-]+$/i.test(trimmed) ? trimmed : undefined;
}

export function classifyAppError(
  error: unknown,
  fallbackMessage: string,
): ClassifiedAppError {
  const code = sanitizeErrorCode((error as { code?: unknown } | null)?.code);
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof (error as { message?: unknown } | null)?.message === "string"
          ? (error as { message: string }).message
          : "";
  const lower = `${code || ""} ${rawMessage}`.toLowerCase();

  if (
    lower.includes("offline") ||
    lower.includes("network") ||
    lower.includes("failed to fetch") ||
    lower.includes("unavailable") ||
    lower.includes("could not reach")
  ) {
    return {
      kind: "offline",
      message: "You appear to be offline or the service could not be reached.",
      recovery: "Check your connection and try again.",
      code,
    };
  }

  if (
    lower.includes("unauthenticated") ||
    lower.includes("session expired") ||
    lower.includes("token expired") ||
    lower.includes("auth/user-token-expired") ||
    lower.includes("auth/id-token-expired")
  ) {
    return {
      kind: "auth",
      message: "Your session has expired. Sign in again to continue.",
      recovery: "Sign in again, then retry.",
      code,
    };
  }

  if (lower.includes("verify your email")) {
    return {
      kind: "permission",
      message: "Please verify your email address before continuing.",
      recovery: "Open the verification link in your inbox, refresh status, and try again.",
      code,
    };
  }

  if (lower.includes("permission") || lower.includes("forbidden") || lower.includes("403")) {
    return {
      kind: "permission",
      message: fallbackMessage,
      recovery: "We couldn't access this data right now. Please try again or sign in again.",
      code,
    };
  }

  if (lower.includes("not-found") || lower.includes("not found") || lower.includes("404")) {
    return {
      kind: "not_found",
      message: "We couldn't find the requested item.",
      recovery: "Refresh the page to make sure it hasn't been moved or removed.",
      code,
    };
  }

  if (
    lower.includes("invalid") ||
    lower.includes("required") ||
    lower.includes("validation") ||
    lower.includes("too long")
  ) {
    return {
      kind: "validation",
      message: fallbackMessage,
      recovery: "Review the entered details and try again.",
      code,
    };
  }

  return {
    kind: "server",
    message: fallbackMessage,
    recovery: "A temporary problem interrupted the request. Please try again.",
    code,
  };
}
