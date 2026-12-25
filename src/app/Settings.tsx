import { useState } from "react";
import { toast } from "sonner";
import { ShieldCheck, MailCheck, KeyRound, AlertTriangle, RotateCcw } from "lucide-react";
import {
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";
import { auth } from "../lib/firebase";
import {
  useAuth,
  save,
  api,
  accept,
  download,
  useData,
  type Session,
} from "../services/api";
import { Button } from "../components/ui/button";
import {
  values,
  Loading,
  Theme,
  applyThemeMode,
  type ThemeMode,
} from "../components/ui/common";
import { confirmDialog } from "../stores/confirm";
import type { Prefs } from "../features/planner/Planner";

type ActiveSession = {
  id: string;
  current: boolean;
  created_at: string;
  expires_at: string;
};

export default function Settings() {
  const user = useAuth((s) => s.user)!;
  const { data, error } = useData<Prefs>("preferences");
  const sessions = useData<ActiveSession[]>("users/me/sessions");
  const [busy, setBusy] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.theme;
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {
      // ignore storage errors
    }
    return "dark";
  });

  const providerIds = new Set(
    (auth.currentUser?.providerData || []).map((p) => p.providerId),
  );
  const hasGoogle = providerIds.has("google.com");
  const hasPassword = providerIds.has("password");
  const providerSummary = [
    hasGoogle && "Google",
    hasPassword && "Email & password",
  ]
    .filter(Boolean)
    .join(" · ");

  function resetOnboardingChecklist() {
    try {
      localStorage.removeItem(`currio:onboarding-dismissed:${user.id}`);
    } catch {
      // ignore storage errors
    }
    toast.success("Getting-started checklist restored on Overview.");
  }

  async function handlePasswordReset() {
    if (!user.email) return;
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, user.email);
      toast.success(`Password reset link sent to ${user.email}.`);
    } catch (e) {
      toast.error((e as Error).message || "Could not send password reset email.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResendVerification() {
    if (!auth.currentUser) return;
    setBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      toast.success("Verification email sent.");
    } catch (e) {
      toast.error((e as Error).message || "Could not send verification email.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAccount() {
    await confirmDialog({
      title: "Delete account permanently?",
      itemName: user.email || user.name,
      description:
        "This permanently deletes your Currio profile, courses, notes, and learning data, then signs you out.",
      consequences: [
        "Export your JSON backup first if you want a copy of your data.",
        "Immutable audit history logs remain protected by security rules.",
        "Deleting your Firebase login may require signing in again if your session is old.",
      ],
      confirmLabel: "Delete account",
      destructive: true,
      onConfirm: async () => {
        setBusy(true);
        try {
          const ok = await save("users/me", undefined, "DELETE", false);
          if (!ok) throw new Error("Could not delete account data.");
          if (auth.currentUser) {
            try {
              await deleteUser(auth.currentUser);
            } catch (e) {
              const code = (e as { code?: string })?.code || "";
              if (code === "auth/requires-recent-login") {
                toast.error(
                  "Profile removed, but deleting your login requires signing in again first.",
                );
              } else {
                toast.error(
                  (e as Error).message || "Could not remove auth account.",
                );
              }
            }
          }
          accept();
          location.replace("/");
        } finally {
          setBusy(false);
        }
      },
    });
  }

  return (
    <>
      <div>
        <h1>Settings</h1>
        <p>Manage your account, study preferences, active session, and data exports.</p>
      </div>
      <div className="pair">
        <form
          className="stack card"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = values(e.currentTarget);
            if (auth.currentUser && d.name) {
              try {
                await updateProfile(auth.currentUser, { displayName: d.name.trim() });
              } catch (err) {
                toast.error((err as Error).message);
                return;
              }
            }
            const out = await save<Session>("users/me", { name: d.name }, "PATCH");
            if (out) {
              accept({
                user: {
                  ...out.user,
                  youtube: user.youtube,
                  emailVerified: auth.currentUser?.emailVerified ?? user.emailVerified,
                },
              });
              toast.success("Profile updated");
            }
          }}
        >
          <h2>Profile</h2>
          <div className="stack !gap-1">
            <p className="text-sm">{user.email}</p>
            {providerSummary && (
              <small>Signed in with {providerSummary}</small>
            )}
          </div>
          <label>
            Name
            <input name="name" defaultValue={user.name} required />
          </label>
          <div className="row wrap">
            <Button>Update profile</Button>
            {hasPassword && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={handlePasswordReset}
              >
                <KeyRound />
                Send password reset
              </Button>
            )}
          </div>
          {hasGoogle && !hasPassword && (
            <small>
              Password management is handled by your Google account.
            </small>
          )}
          {user.emailVerified === false && (
            <div className="row wrap">
              <small className="grow">Email not yet verified.</small>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={handleResendVerification}
              >
                <MailCheck />
                Resend verification
              </Button>
            </div>
          )}
        </form>
        {data ? (
          <form
            className="stack card"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              if (
                await save(
                  "preferences",
                  {
                    theme: localStorage.theme || "dark",
                    daily: Number(f.get("daily")),
                    days: f.getAll("days").map(Number),
                    auto_complete: f.has("complete"),
                    auto_next: f.has("next"),
                  },
                  "PATCH",
                )
              )
                toast.success("Preferences saved");
            }}
          >
            <div className="row">
              <h2 className="grow">Preferences</h2>
              <Theme />
            </div>
            <label>
              Appearance
              <select
                value={themeMode}
                onChange={(e) => {
                  const next = e.target.value as ThemeMode;
                  setThemeMode(next);
                  applyThemeMode(next);
                }}
              >
                <option value="dark">Dark</option>
                <option value="light">Light</option>
                <option value="system">System default</option>
              </select>
            </label>
            <label>
              Daily study minutes
              <input
                name="daily"
                type="number"
                min="1"
                max="1440"
                defaultValue={data.daily}
              />
            </label>
            <fieldset className="row wrap">
              {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                <label key={d}>
                  {d}
                  <input
                    name="days"
                    value={i}
                    type="checkbox"
                    defaultChecked={data.days.includes(i)}
                  />
                </label>
              ))}
            </fieldset>
            <label className="row">
              <input
                type="checkbox"
                name="complete"
                defaultChecked={data.auto_complete}
              />
              Complete lessons at video end
            </label>
            <small>
              Reaching the end records completion. It does not assess mastery.
            </small>
            <label className="row">
              <input
                type="checkbox"
                name="next"
                defaultChecked={data.auto_next}
              />
              Advance to the next lesson
            </label>
            <div className="row wrap">
              <Button>Save preferences</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={resetOnboardingChecklist}
              >
                <RotateCcw />
                Show getting-started checklist
              </Button>
            </div>
          </form>
        ) : (
          <Loading error={error} />
        )}
      </div>

      <section className="card stack">
        <div className="row wrap">
          <div className="row grow">
            <ShieldCheck className="w-4 h-4" />
            <h2>Active session</h2>
          </div>
        </div>
        {sessions.error && <p role="alert">{sessions.error.message}</p>}
        {!sessions.data ? (
          <Loading />
        ) : (
          <div>
            {sessions.data.map((s) => (
              <div className="line row wrap" key={s.id}>
                <div className="grow">
                  <div className="text-sm font-medium">
                    Firebase Authentication session
                  </div>
                  <small className="tabular">
                    Signed in {new Date(s.created_at).toLocaleString()} · Token refreshes automatically
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card stack">
        <h2>Keyboard shortcuts</h2>
        <div className="stack !gap-1 text-sm">
          {[
            ["Ctrl / Cmd + K", "Open global search & command palette"],
            ["Ctrl / Cmd + S", "Save current note or course outline"],
            ["Ctrl / Cmd + Z", "Undo last outline change in Course Builder"],
            ["J / K", "Next or previous lesson in learning workspace"],
            ["F / T", "Toggle focus mode or theater mode while learning"],
            ["Escape", "Close active dialog or menu"],
          ].map(([keys, desc]) => (
            <div className="line row wrap" key={keys}>
              <kbd className="font-mono text-xs shrink-0 w-36">{keys}</kbd>
              <span className="grow">{desc}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="card stack">
        <h2>Storage & privacy</h2>
        <small>
          Your learning data is stored privately under your Firebase account and
          protected by owner-only Firestore security rules. PDFs and external
          study files are linked via URL rather than uploaded to server storage.
          Notes marked for offline reading are cached in browser local storage
          and cleared on sign-out.
        </small>
        <div className="row wrap">
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                download("currio-personal.json", await api("users/me/export"));
              } catch (e) {
                toast.error(String(e));
              }
            }}
          >
            Export personal data (JSON)
          </Button>
        </div>
      </section>

      <section
        className="card stack border-[color-mix(in_srgb,var(--danger)_38%,var(--line))]"
        aria-labelledby="danger-zone-heading"
      >
        <div className="row">
          <AlertTriangle className="w-4 h-4 text-[var(--danger)] shrink-0" />
          <h2 id="danger-zone-heading" className="text-[var(--danger)]">
            Danger zone
          </h2>
        </div>
        <small>
          Permanently deleting your account removes your profile, courses,
          modules, lessons, notes, flashcards, and progress. Export your JSON
          backup above first if you want a copy.
        </small>
        <div className="row wrap">
          <Button
            variant="destructive"
            disabled={busy}
            onClick={handleDeleteAccount}
          >
            Delete account
          </Button>
        </div>
      </section>
    </>
  );
}

export function Help() {
  return (
    <>
      <h1>Help & Documentation</h1>
      <article className="stack max-w-2xl">
        <h2>Build a course</h2>
        <p>
          Choose Create, then Create course. Add modules to group lessons. Drag
          a handle or use the arrow buttons to reorder items. Duplicate modules
          or select multiple lessons to move or remove them. Changes save
          immediately with conflict protection.
        </p>
        <h2>Import from YouTube</h2>
        <p>
          Paste a public playlist, Shorts, live stream, youtu.be link, or watch
          URL. Review availability and duplicates before importing. Without a
          server YouTube API key, use Manual mode to add lessons reliably.
        </p>
        <h2>Learn, practice, and revise</h2>
        <p>
          Open any lesson to study in the 3-pane workspace with theater mode,
          focus mode, timestamped notes, bookmarks, resources, and practice.
          Save flashcards from notes or create decks inside Revision to review
          with SM-2 spaced repetition.
        </p>
        <h2>Shortcuts and privacy</h2>
        <p>
          Press Ctrl or Cmd + K to search across courses, modules, lessons,
          notes, paths, resources, practice, and flashcards. In the learning
          player, use J/K for next/previous lesson, F for focus mode, and T for
          theater mode. Escape closes dialogs. Embedded videos connect to
          YouTube.
        </p>
        <div className="row wrap">
          <a className="link" href="https://www.youtube.com/t/terms">
            YouTube Terms of Service
          </a>
          <a className="link" href="https://policies.google.com/privacy">
            Google Privacy Policy
          </a>
        </div>
      </article>
    </>
  );
}
