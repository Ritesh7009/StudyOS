import { QueryClient, useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { toast } from "sonner";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, parseFriendlyError } from "../lib/firebase";
import { clearUserBrowserStorage, collectDeviceDrafts } from "../lib/storage";


export type User = {
  id: string;
  name: string;
  email: string;
  demo: boolean;
  youtube: boolean;
  emailVerified?: boolean;
};

export type Session = { user: User; access_token?: string };

export const useAuth = create<{ user?: User; ready: boolean }>(() => ({
  ready: false,
}));

export const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});

function isLocalHost(host: string): boolean {
  return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0" || host === "::1";
}

function resolveApiBase(raw?: string): string {
  const value = (raw || "").trim().replace(/\/+$/, "");
  if (!value) return "/api/v1";
  if (value.startsWith("/")) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "/api/v1";
    if (typeof window !== "undefined") {
      // Never make mixed-content HTTP requests from an HTTPS page.
      if (window.location.protocol === "https:" && parsed.protocol === "http:") {
        return "/api/v1";
      }
      // Never send remote browser clients to a stale localhost FastAPI env override.
      if (isLocalHost(parsed.hostname) && !isLocalHost(window.location.hostname)) {
        return "/api/v1";
      }
    }
    return value;
  } catch {
    return "/api/v1";
  }
}

let apiBase = resolveApiBase(import.meta.env?.VITE_API_BASE_URL);
let integratedProxyConfirmed = false;
let authSubscribed = false;
let youtubeEnabled = false;

async function checkServerHealth() {
  try {
    const r = await fetch("/health/ready", { signal: AbortSignal.timeout(8_000) });
    const d = (await r.json().catch(() => null)) as {
      mode?: string;
      youtube_configured?: boolean;
    } | null;
    if (r.ok && d?.mode === "firebase-client-sdk") {
      // Always route YouTube preview requests to the active same-origin TypeScript proxy.
      integratedProxyConfirmed = true;
      apiBase = "/api/v1";
    }
    youtubeEnabled = Boolean(d?.youtube_configured);
    useAuth.setState((s) =>
      s.user && s.user.youtube !== youtubeEnabled
        ? { user: { ...s.user, youtube: youtubeEnabled } }
        : s,
    );
  } catch {
    youtubeEnabled = false;
  }
}

export function accept(s?: Session) {
  const previous = useAuth.getState().user?.id || localStorage.workspace;
  if (previous && previous !== s?.user.id) {
    clearUserBrowserStorage(previous);
  }
  if (s) localStorage.workspace = s.user.id;
  else localStorage.removeItem("workspace");
  if (!s || s.user.id !== useAuth.getState().user?.id) {
    qc.clear();
    toast.dismiss();
    if (useAuth.getState().user) void import("./firestoreApi").then(m => m.clearAccountCache());
  }
  useAuth.setState({ user: s?.user, ready: true });
}

async function fetchYouTubeProxy<T>(
  clean: string,
  method: string,
  body?: unknown,
  externalSignal?: AbortSignal,
): Promise<T> {
  const fbUser = auth.currentUser;
  if (!fbUser) {
    throw new Error("Sign in to preview YouTube playlists and videos.");
  }

  // Ensure we know whether the integrated same-origin proxy is active before using any env override.
  if (!integratedProxyConfirmed) {
    await checkServerHealth();
  }
  const targetUrl = `${integratedProxyConfirmed ? "/api/v1" : apiBase}/${clean}`;

  const runOnce = async (forceRefresh: boolean) => {
    const idToken = await fbUser.getIdToken(forceRefresh);
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 30_000);
    const onAbort = () => controller.abort();
    externalSignal?.addEventListener("abort", onAbort, { once: true });

    try {
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        method,
        headers: {
          "X-StudyOS": "1",
          "Content-Type": "application/json",
          Authorization: "Bearer " + idToken,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const text = await res.text();
      let data: Record<string, unknown> | null = null;
      if (text) {
        try {
          data = JSON.parse(text) as Record<string, unknown>;
        } catch {
          data = null;
        }
      }
      return { res, data };
    } catch (err) {
      if (timedOut) {
        throw new Error("Network request timed out while contacting the YouTube preview server. Please retry.");
      }
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      throw new Error(
        "Server unavailable. Could not reach the Currio YouTube preview endpoint. Check your connection and retry.",
      );
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onAbort);
    }
  };

  let { res, data } = await runOnce(false);
  if (res.status === 401) {
    // Retry once with a freshly minted Firebase ID token.
    ({ res, data } = await runOnce(true));
  }

  if (!res.ok || data === null) {
    if (res.status === 401) {
      throw new Error(
        String(data?.detail || "Firebase authentication expired. Please sign in again."),
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        String(
          data?.detail ||
            "YouTube preview server is unavailable. Please retry in a moment.",
        ),
      );
    }
    throw new Error(
      String(data?.detail || data?.error || "YouTube preview request failed."),
    );
  }
  return data as T;
}

export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const clean = path.replace(/^\/+/, "");

  if (clean === "users/me/export") {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in first.");
    const data = await (await import("./firestoreApi")).firestoreRequest<Record<string, unknown>>(clean);
    if (user !== auth.currentUser) throw new Error("Account changed. Please retry.");
    const appendWarning = (message: string) => {
      data.exportWarning = data.exportWarning ? `${String(data.exportWarning)} ${message}` : message;
      toast.warning(message);
    };
    const fetchAttempts = async (forceRefresh: boolean) => {
      const token = await user.getIdToken(forceRefresh);
      return fetch("/api/v1/account/attempts", {
        headers: { Authorization: "Bearer " + token },
        signal: AbortSignal.timeout(10_000),
      });
    };
    try {
      let res = await fetchAttempts(false);
      if (res.status === 401 && user === auth.currentUser) {
        res = await fetchAttempts(true);
      }
      if (user !== auth.currentUser) throw new Error("Account changed. Please retry.");
      if (!res.ok) {
        appendWarning("Attempts belonging to previously deleted exercises could not be checked right now.");
      } else {
        const extra = (await res.json()) as { available?: boolean; attempts?: unknown[] };
        if (user !== auth.currentUser) throw new Error("Account changed. Please retry.");
        if (extra.available) data.allAttempts = extra.attempts;
        else appendWarning("Attempts belonging to previously deleted exercises could not be checked.");
      }
    } catch (err) {
      if (user !== auth.currentUser) throw err;
      appendWarning("Historical practice attempts were skipped because the server could not be reached.");
    }
    data.deviceDrafts = collectDeviceDrafts(user.uid);
    return data as T;
  }

  // Handle logout via Firebase Auth
  if (clean === "auth/logout") {
    await signOut(auth);
    accept();
    return { ok: true } as T;
  }

  // Keep YouTube API metadata fetches strictly server-side using verified Firebase ID token.
  // Imports (youtube/import) are saved directly to Cloud Firestore below.
  if (
    clean === "youtube/preview" ||
    clean === "youtube/playlists/preview" ||
    clean === "youtube/videos/preview"
  ) {
    return fetchYouTubeProxy<T>(clean, method, body, signal);
  }

  // Route direct email feedback strictly to the authenticated Express backend.
  // Never store new feedback submissions in Firestore or browser caches.
  if (clean === "feedback/status" || (clean === "feedback" && method === "POST")) {
    const fbUser = auth.currentUser;
    if (!fbUser) {
      throw new Error("Sign in to send feedback.");
    }
    const callOnce = async (forceRefresh: boolean) => {
      const idToken = await fbUser.getIdToken(forceRefresh);
      if (auth.currentUser !== fbUser) throw Error("Account changed. Reopen feedback.");
      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, 15_000);
      const onAbort = () => controller.abort();
      signal?.addEventListener("abort", onAbort, { once: true });
      try {
        const res = await fetch(`/api/v1/${clean}`, {
          method,
          cache: "no-store",
          signal: controller.signal,
          headers: {
            "X-StudyOS": "1",
            ...(method !== "GET" ? { "Content-Type": "application/json" } : {}),
            Authorization: "Bearer " + idToken,
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
        });
        const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        return { res, data };
      } catch (err) {
        if (timedOut) {
          throw new Error("Sending feedback timed out. You can safely retry without creating duplicates.");
        }
        if (err instanceof DOMException && err.name === "AbortError") throw err;
        throw new Error("Could not reach the feedback server. Check your connection and retry.");
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      }
    };
    let { res, data } = await callOnce(false);
    if (res.status === 401) {
      ({ res, data } = await callOnce(true));
    }
    if (!res.ok || data === null || (clean === "feedback" && method === "POST" && data.ok !== true)) {
      const detail = String(data?.detail || "Could not send feedback. Please try again.");
      const ref = typeof data?.ref === "string" && /^[A-Z0-9]{8}$/.test(data.ref) ? ` (Ref: ${String(data.ref)})` : "";
      const err = new Error(detail + ref) as Error & { status?: number; code?: string };
      err.status = res.status;
      if (data?.code) err.code = String(data.code);
      throw err;
    }
    return data as T;
  }

  const account = auth.currentUser;
  const { firestoreRequest } = await import("./firestoreApi");
  if (!account || account !== auth.currentUser || account.uid !== useAuth.getState().user?.id)
    throw new Error("Account changed. Reopen your workspace.");
  const result = await firestoreRequest<T>(clean, method, body);
  if (auth.currentUser !== account) throw Error("Account changed. Reopen your workspace.");
  return result;
}

export function refresh(): Promise<boolean> {
  if (authSubscribed) return Promise.resolve(Boolean(auth.currentUser));
  authSubscribed = true;
  void checkServerHealth();
  return new Promise((resolve) => {
    let first = true;
    onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          await (await import("./firestoreApi")).ensureUserProfile(
            fbUser.uid,
            fbUser.displayName || fbUser.email?.split("@")[0] || "Learner",
            fbUser.email || "",
          );
        } catch (e) {
          toast.error(parseFriendlyError(e));
        }
        if (auth.currentUser !== fbUser) return;
        accept({
          user: {
            id: fbUser.uid,
            name: fbUser.displayName || fbUser.email?.split("@")[0] || "Learner",
            email: fbUser.email || "",
            demo: false,
            youtube: youtubeEnabled,
            emailVerified: fbUser.emailVerified,
          },
        });
      } else {
        accept();
      }
      if (first) {
        first = false;
        resolve(Boolean(fbUser));
      }
    });
  });
}

export function useData<T>(path: string, enabled = true) {
  const ready = useAuth((s) => s.ready);
  const uid = useAuth((s) => s.user?.id);
  return useQuery({
    queryKey: [path, uid],
    queryFn: ({ signal }) => api<T>(path, "GET", undefined, signal),
    enabled: enabled && ready && Boolean(uid),
  });
}

export async function save<T = unknown>(
  path: string,
  body?: unknown,
  method = "POST",
  invalidate = true,
) {
  try {
    const out = await api<T>(path, method, body);
    if (invalidate) {
      const domain = path.split("/")[0];
      const affected: Record<string,string[]> = {
        cards:["cards","analytics","search"], decks:["decks","cards","analytics"],
        notes:["notes","analytics","search"], tasks:["tasks","analytics"], planner:["tasks","analytics"], routines:["routines","tasks","analytics"],
        attempts:["practice","attempts","analytics"], practice:["practice","attempts","search","analytics"],
        sessions:["sessions","analytics"], resources:["resources","analytics","search"], bookmarks:["bookmarks","analytics"],
        mistakes:["mistakes","search","analytics"], feedback:["feedback"],
      };
      await qc.invalidateQueries({predicate: q => !affected[domain] ||
        affected[domain].includes(String(q.queryKey[0]).split(/[/?]/)[0])});
    }
    return out;
  } catch (e) {
    toast.error(parseFriendlyError(e));
    return undefined;
  }
}

export async function remove(
  path: string,
  label = "this item",
  options?: {
    title?: string;
    description?: string;
    consequences?: string[];
    confirmLabel?: string;
  },
) {
  const { confirmDialog } = await import("../stores/confirm");
  let succeeded = false;
  await confirmDialog({
    title: options?.title || "Delete item",
    itemName: label,
    description:
      options?.description ||
      "This permanently removes this item. This action cannot be undone.",
    consequences: options?.consequences,
    confirmLabel: options?.confirmLabel || "Delete",
    destructive: true,
    onConfirm: async () => {
      const res = await api(path, "DELETE");
      await qc.invalidateQueries();
      succeeded = res !== undefined;
    },
  });
  return succeeded ? true : undefined;
}

export function download(name: string, data: unknown) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([typeof data === "string" ? data : JSON.stringify(data, null, 2)]),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

if (typeof window !== "undefined") window.addEventListener("storage", (e) => {
  if (e.key === "workspace" && e.newValue !== useAuth.getState().user?.id)
    location.reload();
});
