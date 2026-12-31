import type { Note } from "../types";

export type OfflineCachedNote = {
  note: Note;
  uid: string;
  draft?: string;
};

export type StorageLike = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

export const USER_LOCAL_PREFIXES = [
  "currio:note-cache:",
  "currio:note-draft:",
  "currio:practice-draft:",
  "currio:timer:",
  "currio:quick-study:",
  "currio:study-reminders:",
  "currio:onboarding-dismissed:",
  "studyos:lastLesson:",
  "note:",
] as const;

export const USER_SESSION_PREFIXES = ["studyos:courses-filters:"] as const;

export function offlineNoteKey(uid: string, noteId: string) {
  return `currio:note-cache:${uid}:${noteId}`;
}

export function legacyOfflineNoteKey(noteId: string) {
  return `note:${noteId}`;
}

export function safeSetStorageItem(
  key: string,
  value: string,
  storage: Pick<Storage, "setItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function safeRemoveStorageItem(
  key: string,
  storage: Pick<Storage, "removeItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): void {
  if (!storage) return;
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage removal errors
  }
}

function listStorageKeys(storage: StorageLike | undefined): string[] {
  if (!storage) return [];
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null) keys.push(k);
  }
  return keys;
}

function keyBelongsToUser(key: string, uid: string, storage: Pick<StorageLike, "getItem">): boolean {
  if (key === `currio:focus:${uid}` || key === `currio:new-user-onboarding:${uid}`) return true;
  if (key === `currio:timer:${uid}`) return true;
  if (key === `currio:quick-study:${uid}`) return true;
  if (key === `currio:onboarding-dismissed:${uid}`) return true;
  if (key === `studyos:lastLesson:${uid}`) return true;
  if (key === `studyos:courses-filters:${uid}`) return true;
  if (key.startsWith(`currio:note-cache:${uid}:`)) return true;
  if (key.startsWith(`currio:note-draft:${uid}:`)) return true;
  if (key.startsWith(`currio:practice-draft:${uid}:`)) return true;
  if (key.startsWith(`currio:study-reminders:${uid}:`)) return true;
  if (key.startsWith("note:")) {
    try {
      const parsed = JSON.parse(storage.getItem(key) || "null") as { uid?: unknown } | null;
      return parsed?.uid === uid;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Clears learner-scoped browser storage entries.
 * - Omitting `uid` removes all known learner keys. Account transitions always supply it.
 * - Supplying `uid` removes only entries belonging to that user.
 */
export function clearUserBrowserStorage(
  uid?: string,
  local: StorageLike | undefined = typeof localStorage !== "undefined" ? localStorage : undefined,
  session: StorageLike | undefined = typeof sessionStorage !== "undefined"
    ? sessionStorage
    : undefined,
): void {
  for (const key of listStorageKeys(local)) {
    const shouldClear = uid
      ? keyBelongsToUser(key, uid, local!)
      : USER_LOCAL_PREFIXES.some((prefix) => key.startsWith(prefix));
    if (shouldClear) safeRemoveStorageItem(key, local);
  }
  for (const key of listStorageKeys(session)) {
    const shouldClear = uid
      ? key === `studyos:courses-filters:${uid}`
      : USER_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix));
    if (shouldClear) safeRemoveStorageItem(key, session);
  }
}

export function readOfflineNotes(
  uid: string,
  storage: StorageLike | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): Array<{ key: string; entry: OfflineCachedNote; legacy: boolean }> {
  if (!storage || !uid) return [];
  const byId = new Map<string, { key: string; entry: OfflineCachedNote; legacy: boolean }>();
  const scopedPrefix = `currio:note-cache:${uid}:`;
  for (const key of listStorageKeys(storage)) {
    const isScoped = key.startsWith(scopedPrefix);
    const isLegacy = key.startsWith("note:");
    if (!isScoped && !isLegacy) continue;
    try {
      const parsed = JSON.parse(storage.getItem(key) || "") as OfflineCachedNote | null;
      if (!parsed?.note?.id || parsed.uid !== uid) continue;
      // Scoped key takes precedence over any legacy entry for the same note.
      if (isScoped || !byId.has(parsed.note.id)) {
        byId.set(parsed.note.id, { key, entry: parsed, legacy: isLegacy });
      }
    } catch {
      // Ignore malformed cached note entries
    }
  }
  return Array.from(byId.values());
}

export function hasOfflineNote(
  uid: string,
  noteId: string,
  storage: Pick<Storage, "getItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): boolean {
  if (!storage || !uid || !noteId) return false;
  try {
    return Boolean(
      storage.getItem(offlineNoteKey(uid, noteId)) ||
        keyBelongsToUser(legacyOfflineNoteKey(noteId), uid, storage),
    );
  } catch {
    return false;
  }
}

export function writeOfflineNote(
  entry: OfflineCachedNote,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): boolean {
  const key = offlineNoteKey(entry.uid, entry.note.id);
  const ok = safeSetStorageItem(key, JSON.stringify(entry), storage);
  if (ok && storage && keyBelongsToUser(legacyOfflineNoteKey(entry.note.id), entry.uid, storage)) {
    // Clean up legacy unscoped duplicate once safely written under the scoped key.
    safeRemoveStorageItem(legacyOfflineNoteKey(entry.note.id), storage);
  }
  return ok;
}

export function removeOfflineNote(
  uid: string,
  noteId: string,
  storage: Pick<Storage, "getItem" | "removeItem"> | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): void {
  safeRemoveStorageItem(offlineNoteKey(uid, noteId), storage);
  const legacy = legacyOfflineNoteKey(noteId);
  if (storage && keyBelongsToUser(legacy, uid, storage)) safeRemoveStorageItem(legacy, storage);
}

export function collectDeviceDrafts(
  uid: string,
  storage: StorageLike | undefined = typeof localStorage !== "undefined"
    ? localStorage
    : undefined,
): Array<{ key: string; value: unknown }> {
  if (!storage || !uid) return [];
  const out: Array<{ key: string; value: unknown }> = [];
  for (const key of listStorageKeys(storage)) {
    if (key.startsWith(`currio:practice-draft:${uid}:`)) {
      out.push({ key, value: storage.getItem(key) });
      continue;
    }
    const isScopedJson =
      key === `currio:timer:${uid}` ||
      key === `currio:quick-study:${uid}` ||
      key.startsWith(`currio:note-draft:${uid}:`) ||
      key.startsWith(`currio:note-cache:${uid}:`);
    const isLegacyNote = key.startsWith("note:");
    if (!isScopedJson && !isLegacyNote) continue;
    const raw = storage.getItem(key);
    let value: unknown;
    try {
      value = JSON.parse(raw || "null");
    } catch {
      if (isLegacyNote) continue; // Cannot attribute corrupt, unscoped entries.
      value = raw;
    }
    if (
      isLegacyNote &&
      (!value || typeof value !== "object" || (value as { uid?: unknown }).uid !== uid)
    ) {
      continue;
    }
    out.push({ key, value });
  }
  return out;
}

export function effectiveDesktopAlerts(
  storedPreference: boolean,
  permission: NotificationPermission | "unsupported",
): boolean {
  return storedPreference && permission === "granted";
}
