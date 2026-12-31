import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, download, qc, useAuth } from "../services/api";
import {
  readOfflineNotes,
  writeOfflineNote,
  type OfflineCachedNote,
} from "../lib/storage";
import type { Note } from "../types";
import { Logo } from "../components/ui/common";
import { Button } from "../components/ui/button";
import { StripeGuides } from "../components/ui/effects";

function readWorkspaceOfflineNotes(): OfflineCachedNote[] {
  const uid = (() => {
    try {
      return localStorage.getItem("workspace") || "";
    } catch {
      return "";
    }
  })();
  return readOfflineNotes(uid).map((item) => item.entry);
}

export function Offline() {
  const [items, set] = useState(readWorkspaceOfflineNotes);
  const [storageWarning, setStorageWarning] = useState(false);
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
          {storageWarning && (
            <p role="alert" className="text-sm text-[var(--danger)]">
              Could not update this offline draft. Browser storage may be full or restricted.
            </p>
          )}
        </div>
        {items.map((c) => (
          <label key={c.note.id} className="stack !gap-1.5">
            <span className="text-sm font-medium">{c.note.title}</span>
            <textarea
              rows={8}
              value={c.draft ?? c.note.body}
              onChange={(e) => {
                const ok = writeOfflineNote({ ...c, draft: e.target.value });
                setStorageWarning(!ok);
                set(readWorkspaceOfflineNotes());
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
  const syncAttemptsRef = useRef(new Map<string, number>());
  const inFlightRef = useRef(new Set<string>());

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
    const uid = user.id;
    let active = true;
    const warnings = new Set<string>();

    async function sync(c: OfflineCachedNote) {
      if (c.uid !== uid || c.draft === undefined) return;
      const noteId = c.note.id;
      const key = uid + ":" + noteId;
      if (inFlightRef.current.has(key)) return;
      const lastAttempt = syncAttemptsRef.current.get(key) || 0;
      if (Date.now() - lastAttempt < 10_000) return;

      inFlightRef.current.add(key);
      syncAttemptsRef.current.set(key, Date.now());
      const expectedDraft = c.draft;
      const expectedUpdatedAt = c.note.updated_at;

      try {
        const note = await api<Note>("notes/" + noteId, "PATCH", {
          body: expectedDraft,
          modified: expectedUpdatedAt,
        });
        if (!active || useAuth.getState().user?.id !== uid) return;
        const latest = readOfflineNotes(uid).find((item) => item.entry.note.id === noteId)?.entry;
        if (
          latest &&
          (latest.draft === expectedDraft && latest.note.updated_at === expectedUpdatedAt)
        ) {
          writeOfflineNote({ note, uid });
          syncAttemptsRef.current.delete(key);
          void qc.invalidateQueries({
            predicate: (q) => String(q.queryKey[0]).startsWith("notes"),
          });
        }
      } catch {
        if (!active || useAuth.getState().user?.id !== uid) return;
        warnings.add("offline-sync-" + key);
        toast.error(
          "Could not merge offline edits to " +
            c.note.title +
            ". Your draft is saved on this device.",
          {
            id: "offline-sync-" + key,
            duration: Infinity,
            action: {
              label: "Export draft",
              onClick: () => download("draft.md", expectedDraft),
            },
          },
        );
      } finally {
        inFlightRef.current.delete(key);
      }
    }

    readOfflineNotes(uid).forEach(({ entry }) => void sync(entry));
    return () => {
      active = false;
      warnings.forEach(id => toast.dismiss(id));
    };
  }, [online, user?.id]);

  return online;
}
