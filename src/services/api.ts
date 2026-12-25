import { QueryClient, useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { toast } from "sonner";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth, parseFriendlyError } from "../lib/firebase";
import { ensureUserProfile, firestoreRequest } from "./firestoreApi";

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

const base = import.meta.env.VITE_API_BASE_URL || "/api/v1";
let authSubscribed = false;
let youtubeEnabled = false;

async function checkServerHealth() {
  try {
    const r = await fetch("/health/ready");
    const d = (await r.json().catch(() => null)) as { youtube_configured?: boolean } | null;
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
  if (!s || (localStorage.workspace && localStorage.workspace !== s.user.id)) {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("note:"))
      .forEach((k) => localStorage.removeItem(k));
  }
  if (s) localStorage.workspace = s.user.id;
  else localStorage.removeItem("workspace");
  if (!s || s.user.id !== useAuth.getState().user?.id) qc.clear();
  useAuth.setState({ user: s?.user, ready: true });
}

export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const clean = path.replace(/^\/+/, "");

  // Handle logout via Firebase Auth
  if (clean === "auth/logout") {
    await signOut(auth);
    accept();
    return { ok: true } as T;
  }

  // Keep YouTube API metadata fetches strictly server-side using verified Firebase ID token.
  // Imports (youtube/import) are saved directly to Cloud Firestore below.
  if (
    clean === "youtube/playlists/preview" ||
    clean === "youtube/videos/preview"
  ) {
    const idToken = auth.currentUser ? await auth.currentUser.getIdToken() : "";
    const res = await fetch(base + "/" + clean, {
      signal,
      method,
      headers: {
        "X-StudyOS": "1",
        "Content-Type": "application/json",
        ...(idToken ? { Authorization: "Bearer " + idToken } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || data === null) {
      throw new Error(data?.detail || data?.error || "YouTube request failed.");
    }
    return data as T;
  }

  return firestoreRequest<T>(clean, method, body);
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
          await ensureUserProfile(
            fbUser.uid,
            fbUser.displayName || fbUser.email?.split("@")[0] || "Learner",
            fbUser.email || "",
          );
        } catch (e) {
          toast.error(parseFriendlyError(e));
        }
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
    if (invalidate) await qc.invalidateQueries();
    return out;
  } catch (e) {
    toast.error(parseFriendlyError(e));
    return undefined;
  }
}

export async function remove(path: string, label = "this item") {
  if (confirm("Delete " + label + "? This cannot be undone."))
    return save(path, undefined, "DELETE");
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

window.addEventListener("storage", (e) => {
  if (e.key === "workspace" && e.newValue !== useAuth.getState().user?.id)
    location.reload();
});
