const AUTH_PATHS = ["/login", "/signin", "/signup", "/register"];

/**
 * Returns a validated same-origin relative path (preserving query string and hash)
 * or "/" when the target is missing, external, protocol-relative, or an auth route.
 */
export function readSafeNext(rawInput?: string | null): string {
  let raw = rawInput;
  if (raw === undefined) {
    try {
      raw = new URLSearchParams(window.location.search).get("next") || "";
    } catch {
      return "/";
    }
  }
  if (!raw || typeof raw !== "string") return "/";
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/";
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return "/";
  try {
    const parsed = new URL(trimmed, "https://currio.invalid");
    if (parsed.origin !== "https://currio.invalid") return "/";
    if (
      AUTH_PATHS.some(
        (p) => parsed.pathname === p || parsed.pathname.startsWith(p + "/"),
      )
    ) {
      return "/";
    }
    return parsed.pathname + parsed.search + parsed.hash;
  } catch {
    return "/";
  }
}

/**
 * Builds a login URL preserving the current deep link (path + search + hash).
 */
export function buildAuthRedirect(
  pathname: string,
  search = "",
  hash = "",
): string {
  const safe = readSafeNext(pathname + search + hash);
  if (!safe || safe === "/") return "/login";
  return "/login?next=" + encodeURIComponent(safe);
}

/**
 * Strips query parameters and hashes so feedback records never capture sensitive tokens or searches.
 */
export function sanitizeRoutePath(pathname: string): string {
  if (!pathname) return "/";
  const clean = pathname.split("?")[0].split("#")[0].trim();
  const prefixed = clean ? (clean.startsWith("/") ? clean : "/" + clean) : "/";
  return prefixed.slice(0, 160);
}
