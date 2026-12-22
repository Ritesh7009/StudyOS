import { QueryClient, useQuery } from "@tanstack/react-query";
import { create } from "zustand";
import { toast } from "sonner";
export type User = {
  id: string;
  name: string;
  email: string;
  demo: boolean;
  youtube: boolean;
};
export type Session = { user: User; access_token?: string };
export const useAuth = create<{ user?: User; ready: boolean }>(() => ({
  ready: false,
}));
export const qc = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000 } },
});
let token = "",
  pending: Promise<boolean> | undefined;
const base = import.meta.env.VITE_API_BASE_URL || "/api/v1";
export function accept(s?: Session) {
  if (!s || (localStorage.workspace && localStorage.workspace !== s.user.id))
    Object.keys(localStorage)
      .filter((k) => k.startsWith("note:"))
      .forEach((k) => localStorage.removeItem(k));
  if (s) localStorage.workspace = s.user.id;
  else localStorage.removeItem("workspace");
  if (!s || s.user.id !== useAuth.getState().user?.id) qc.clear();
  token = s ? s.access_token || token : "";
  useAuth.setState({ user: s?.user, ready: true });
}
export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
  retry = true,
): Promise<T> {
  const auth = token;
  const res = await fetch(base + "/" + path, {
    signal,
    credentials: "include",
    method,
    headers: {
      "X-StudyOS": "1",
      "Content-Type": "application/json",
      ...(auth ? { Authorization: "Bearer " + auth } : {}),
    },
    body: JSON.stringify(body),
    keepalive: path.endsWith("/progress"),
  });
  if (res.status === 401 && auth && retry && !path.startsWith("auth/")) {
    const uid = useAuth.getState().user?.id;
    if (
      (token !== auth || (await refresh())) &&
      uid === useAuth.getState().user?.id
    )
      return api(path, method, body, signal, false);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null)
    throw Error(
      data?.detail ||
        data?.error ||
        "Cannot reach StudyOS. Check the server and try again.",
    );
  return data;
}
export function refresh() {
  async function run() {
    try {
      accept(await api<Session>("auth/refresh", "POST"));
      return true;
    } catch (e) {
      if ((e as Error).message === "Session expired.") accept();
      else {
        toast.error((e as Error).message);
        useAuth.setState({ ready: true });
      }
      return false;
    }
  }
  return (pending ??= (
    navigator.locks
      ? Promise.resolve(navigator.locks.request("studyos-session", run))
      : run()
  ).finally(() => {
    pending = undefined;
  }));
}
export function useData<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<T>(path, "GET", undefined, signal),
    enabled,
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
    toast.error((e as Error).message);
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
