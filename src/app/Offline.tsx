import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, download, qc, useAuth } from "../services/api";
import type { Note } from "../types";
import { Logo } from "../components/ui/common";
import { Button } from "../components/ui/button";
import { StripeGuides } from "../components/ui/effects";
type Cached = { note: Note; uid: string; draft?: string };
function cached(): Cached[] {
  const out: Cached[] = [];
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith("note:")) continue;
    try {
      const parsed = JSON.parse(localStorage.getItem(k) || "");
      if (parsed?.note?.id && parsed?.uid && parsed.uid === localStorage.workspace) out.push(parsed as Cached);
    } catch {
      // Ignore malformed cached note entry
    }
  }
  return out;
}
export function Offline() {
  const [items, set] = useState(cached);
  return (
    <main className="offline-shell">
      <StripeGuides />
      <div className="offline-card">
        <Logo />
        <div className="stack !gap-2">
          <h1>Offline notes</h1>
          <p className="text-sm muted">
            Only notes saved on this device are available. Edits sync automatically
            after you reconnect and sign in.
          </p>
        </div>
        {items.map((c) => (
          <label key={c.note.id} className="stack !gap-1.5">
            <span className="text-sm font-medium">{c.note.title}</span>
            <textarea
              rows={8}
              value={c.draft ?? c.note.body}
              onChange={(e) => {
                localStorage.setItem(
                  "note:" + c.note.id,
                  JSON.stringify({ ...c, draft: e.target.value }),
                );
                set(cached());
              }}
            />
          </label>
        ))}
        <Button onClick={() => location.reload()} className="w-fit">
          Try reconnecting
        </Button>
      </div>
    </main>
  );
}
export function useConnectivity() {
  const user = useAuth((s) => s.user);
  const [online, set] = useState(navigator.onLine);
  useEffect(() => {
    function check() {
      set(navigator.onLine);
    }
    window.addEventListener("online", check);
    window.addEventListener("offline", check);
    return () => {
      window.removeEventListener("online", check);
      window.removeEventListener("offline", check);
    };
  }, []);
  useEffect(() => {
    if (!online || !user) return;
    async function sync(c: Cached) {
      if (c.uid !== user?.id || c.draft === undefined) return;
      const key = "note:" + c.note.id;
      try {
        const note = await api<Note>("notes/" + c.note.id, "PATCH", {
          body: c.draft,
          modified: c.note.updated_at,
        });
        if (localStorage.getItem(key) === JSON.stringify(c)) {
          localStorage.setItem(key, JSON.stringify({ note, uid: c.uid }));
          void qc.invalidateQueries();
        }
      } catch {
        toast.error(
          "Could not merge offline edits to " +
            c.note.title +
            ". Your draft is saved on this device.",
          {
            duration: Infinity,
            action: {
              label: "Export draft",
              onClick: () => download("draft.md", c.draft),
            },
          },
        );
      }
    }
    cached().forEach((c) => void sync(c));
  }, [online, user?.id]);
  return online;
}
