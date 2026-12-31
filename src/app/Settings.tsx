import {ListPageSkeleton} from "../components/ui/Skeletons";
import { useState, useEffect, useRef } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { ShieldCheck, MailCheck, KeyRound, AlertTriangle, RotateCcw } from "lucide-react";
import {
  EmailAuthProvider, GoogleAuthProvider, reauthenticateWithCredential, reauthenticateWithPopup, signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";
import { auth } from "../lib/firebase";
import { clearUserBrowserStorage } from "../lib/storage";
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
  applyThemeMode,
  useLightTheme,
  useThemeMode,
} from "../components/ui/common";
import { SPRING_SNAPPY } from "../components/ui/Motion";
import { SpringAccordion } from "../components/ui/skiper";
import { ScheduleActionButton } from "../components/ui/flagship";
import {
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui/primitives";
import { confirmDialog } from "../stores/confirm";
import type { Prefs } from "../features/planner/Planner";

type ActiveSession = {
  id: string;
  current: boolean;
  created_at: string;
};

export default function Settings() {
  const user = useAuth((s) => s.user)!;
  const { data, error } = useData<Prefs>("preferences");
  const sessions = useData<ActiveSession[]>("users/me/sessions");
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [busy, setBusy] = useState(false);
  const themeMode = useThemeMode();
  const light = useLightTheme();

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

  const deleting = useRef(false);
  const [deletionEnabled, setDeletionEnabled] = useState<boolean | null>(null);
  const privacyEmail = import.meta.env.VITE_PRIVACY_EMAIL?.trim();
  const [password, setPassword] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/health/ready", { signal: controller.signal, cache: "no-store" })
      .then(async r => r.ok && (await r.json()).deletion_enabled === true)
      .then(setDeletionEnabled)
      .catch(() => { if (!controller.signal.aborted) setDeletionEnabled(false); });
    return () => controller.abort();
  }, []);

  async function handleDeleteAccount() {
    const current = auth.currentUser;
    if (!current || current.uid !== user.id || deleting.current || !deletionEnabled) return;
    await confirmDialog({
      title: "Delete account permanently?",
      itemName: user.email || user.name,
      description: "After you verify your identity, Currio will remove all workspace data, submitted answers, review history and your login.",
      consequences: ["Download your export first. This cannot be undone.", "If cleanup stops, return here and retry with the same login."],
      confirmLabel: "Verify and delete",
      destructive: true,
      onConfirm: async report => {
        if (deleting.current) throw Error("Deletion already in progress.");
        deleting.current = true;
        setBusy(true);
        try {
          if (auth.currentUser !== current) throw new Error("Account changed. Reopen Settings.");
          report("Verifying your identity…", 5);
          let token: string;
          try {
            if (hasGoogle) await reauthenticateWithPopup(current, new GoogleAuthProvider());
            else await reauthenticateWithCredential(current, EmailAuthProvider.credential(user.email, password));
            token = await current.getIdToken(true);
          } catch {
            throw Error("Identity verification failed. Close this dialog and retry with the same account.");
          }
          if (auth.currentUser !== current) throw Error("Account changed. Reopen Settings.");
          report("Removing your workspace and login…", 35);
          const res = await fetch("/api/v1/account", {
            method: "DELETE",
            headers: { Authorization: "Bearer " + token, "X-StudyOS": "1" },
          }).catch(() => { throw new Error("Deletion status unknown. Sign in again and retry if your account remains."); });
          const result = await res.json().catch(() => ({ detail: "Deletion status unknown. Check your login before retrying." }));
          if (!res.ok || !result.ok) throw new Error(result.detail || "Deletion incomplete. Retry from Settings.");
          clearUserBrowserStorage(current.uid);
          if (auth.currentUser === current) {
            await signOut(auth).catch(() => undefined);
            accept();
            try { sessionStorage.setItem("currio:erased", "1"); } catch { /* Storage unavailable. */ }
            location.replace("/");
          }
        } finally {
          deleting.current = false;
          setBusy(false);
        }
      },
    });
    setPassword("");
  }

  const [autoComplete, setAutoComplete] = useState(true);
  const [autoNext, setAutoNext] = useState(true);
  useEffect(() => {
    if (data) {
      setAutoComplete(Boolean(data.auto_complete));
      setAutoNext(Boolean(data.auto_next));
    }
  }, [data]);

  return (
    <>
      <div className="stack !gap-1.5">
        <h1>Settings</h1>
        <p className="muted">
          Manage your profile, appearance, study schedule, shortcuts, and data exports.
        </p>
      </div>

      <Tabs defaultValue="appearance" className="stack !gap-5">
        <TabsList variant="segmented" aria-label="Settings sections" className="w-fit flex-wrap">
          <TabsTrigger value="appearance">Appearance &amp; Study</TabsTrigger>
          <TabsTrigger value="account">Profile &amp; Session</TabsTrigger>
          <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
          <TabsTrigger value="data">Data &amp; Privacy</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="stack">
          {data ? (
            <form
              key={JSON.stringify([data.daily,data.days,data.timezone])}
              className="stack card max-w-2xl"
              onSubmit={async (e) => {
                e.preventDefault();
                if (savingPrefs) return;
                setSavingPrefs(true);
                const f = new FormData(e.currentTarget);
                if (
                  await save(
                    "preferences",
                    {
                      theme: light ? "light" : "dark",
                      timezone: String(f.get("timezone")),
                      daily: Number(f.get("daily")),
                      days: f.getAll("days").map(Number),
                      auto_complete: autoComplete,
                      auto_next: autoNext,
                    },
                    "PATCH",
                  )
                )
                  toast.success("Preferences saved");
                setSavingPrefs(false);
              }}
            >
              <h2>Appearance</h2>
              <div className="settings-theme-cards" role="group" aria-label="Theme mode">
                {([
                  ["light", "Refined Monochrome", "Clean white canvas with graphite and indigo"],
                  ["dark", "Obsidian", "Deep neutral dark with crisp contrast"],
                  ["system", "System", "Follow device appearance"],
                ] as const).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    className="settings-theme-opt"
                    aria-pressed={themeMode === val}
                    onClick={(e) => {
                      const origin =
                        e.clientX > 0 || e.clientY > 0
                          ? { clientX: e.clientX, clientY: e.clientY }
                          : null;
                      applyThemeMode(val, origin);
                    }}
                  >
                    {themeMode === val && (
                      <motion.span
                        layoutId="settings-theme-active"
                        className="settings-theme-ring"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`settings-theme-swatch is-${val}`}
                      aria-hidden="true"
                    >
                      <i />
                      <b />
                    </span>
                    <span>{title}</span>
                    <small>{desc}</small>
                  </button>
                ))}
              </div>

              <div className="appearance-sample" data-light={light} aria-hidden="true">
                {(["dark", "light"] as const).map((palette) => (
                  <div className={`appearance-sample-palette appearance-sample-${palette}`} key={palette}>
                    <div className="appearance-sample-lesson">
                      <small>Lesson preview</small>
                      <strong>Python foundations</strong>
                      <span className="appearance-sample-progress" />
                    </div>
                  </div>
                ))}
              </div>

              <div className="stack !gap-3 pt-2 border-t border-[var(--line)]">
                <h2>Study schedule</h2>
                <label className="max-w-xs">
                  Daily study minutes
                  <input
                    name="daily"
                    type="number"
                    min="1"
                    max="1440"
                    defaultValue={data.daily}
                  />
                </label>
                <div className="stack !gap-1.5">
                  <span className="text-sm font-medium">Active study days</span>
                  <fieldset className="settings-days" aria-label="Active study days">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
                      <label key={d} className="settings-day-pill">
                        <input
                          name="days"
                          value={i}
                          type="checkbox"
                          defaultChecked={data.days.includes(i)}
                        />
                        <span>{d}</span>
                      </label>
                    ))}
                  </fieldset>
                </div>
              </div>

              <div className="stack !gap-0">
                <div className="settings-switch-row">
                  <div className="stack !gap-0.5">
                    <span className="text-sm font-medium">Complete lessons at video end</span>
                    <small>
                      Reaching the end records completion. It does not assess mastery.
                    </small>
                  </div>
                  <Switch
                    checked={autoComplete}
                    onCheckedChange={setAutoComplete}
                    aria-label="Complete lessons at video end"
                  />
                </div>
                <div className="settings-switch-row">
                  <div className="stack !gap-0.5">
                    <span className="text-sm font-medium">Advance to the next lesson</span>
                    <small>Automatically open the next lesson after finishing.</small>
                  </div>
                  <Switch
                    checked={autoNext}
                    onCheckedChange={setAutoNext}
                    aria-label="Advance to the next lesson"
                  />
                </div>
              </div>

              <div className="row wrap pt-1">
                <label>Study timezone
                  <input name="timezone" required maxLength={64} defaultValue={data.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone} />
                </label>
                <Button disabled={savingPrefs}>{savingPrefs ? "Saving…" : "Save preferences"}</Button>
                <Button type="button" variant="secondary" onClick={() => window.dispatchEvent(new CustomEvent("currio:setup", { detail: user.id }))}>Revisit study setup</Button>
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
            <ListPageSkeleton section kind="settings" error={error} />
          )}
        </TabsContent>

        <TabsContent value="account" className="stack max-w-2xl">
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
              {providerSummary && <small>Signed in with {providerSummary}</small>}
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
              <small>Password management is handled by your Google account.</small>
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

          <section className="card stack">
            <div className="row wrap">
              <div className="row grow">
                <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
                <h2>Active session</h2>
              </div>
            </div>
            {!sessions.data ? (
              <ListPageSkeleton section kind="settings" error={sessions.error} />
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
        </TabsContent>

        <TabsContent value="shortcuts" className="stack max-w-2xl">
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
        </TabsContent>

        <TabsContent value="data" className="stack max-w-2xl">
          <section className="card stack">
            <h2>Storage &amp; privacy</h2>
            <small>
              Your learning data is stored privately under your Firebase account and
              protected by owner-only Firestore security rules. PDFs and external
              study files are linked via URL rather than uploaded to server storage.
              Notes marked for offline reading are cached in browser local storage
              and cleared on sign-out. Direct feedback submitted through Send feedback
              is emailed to the developer through Resend and is not stored in your
              account history; any older feedback records saved before this change
              remain included in your JSON export below.
            </small>
            <div className="row wrap">
              <ScheduleActionButton
                variant="secondary"
                idleLabel="Export personal data (JSON)"
                doneLabel="Exported"
                onAction={async () => {
                  try {
                    const exportData = await api<{
                      routineExportWarning?: string;
                      export_notes?: {
                        warnings?: string[];
                        failed_collections?: string[];
                      };
                    }>("users/me/export");
                    const failedCols = exportData.export_notes?.failed_collections || [];
                    const warnings = [
                      exportData.routineExportWarning,
                      ...(exportData.export_notes?.warnings || []),
                    ].filter(Boolean);
                    if (warnings.length || failedCols.length) {
                      const prefix = failedCols.length
                        ? `Incomplete export (${failedCols.join(", ")}): `
                        : "Incomplete export: ";
                      toast.warning(prefix + warnings.join(" "), { duration: Infinity });
                      download("currio-personal-incomplete.json", exportData);
                      return false;
                    }
                    download("currio-personal.json", exportData);
                    return true;
                  } catch (e) {
                    toast.error(String(e));
                    return false;
                  }
                }}
              />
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
            {deletionEnabled === null && <p role="status">Checking deletion availability…</p>}
            {deletionEnabled === false && (
              <p role="status">
                Self-service account deletion is currently unavailable. Export a backup first.
                {privacyEmail ? (
                  <> <a className="link" href={"mailto:" + privacyEmail + "?subject=Currio%20account%20deletion"}>Request manual deletion by email</a> from your account address.</>
                ) : (
                  <> Use <a className="link" href="/feedback">Send feedback</a> from a verified account,
                    choose Other, request account deletion and allow contact for verification.
                    If sending is unavailable, contact your beta organizer privately.</>
                )} A request still requires operator confirmation. Never send your password.
              </p>
            )}
            {deletionEnabled && !hasGoogle && hasPassword && (
              <label>
                Current password
                <input
                  autoComplete="current-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </label>
            )}
            <small>
              Permanently deleting your account removes your profile, courses,
              modules, lessons, notes, flashcards, bookmarks, schedules, practice drafts,
              study sessions, progress, and any historical
              feedback stored in Firestore. Feedback already emailed to the
              developer may remain in the developer&apos;s email system or Resend logs
              and is not automatically deleted by account erasure. Export your JSON
              backup above first if you want a copy.
            </small>
            <div className="row wrap">
              <Button
                variant="destructive"
                disabled={busy || !deletionEnabled || (!hasGoogle && (!hasPassword || !password))}
                onClick={handleDeleteAccount}
              >
                Delete account
              </Button>
            </div>
          </section>
        </TabsContent>
      </Tabs>
    </>
  );
}

export function Help() {
  const shortcuts = [
    [["Ctrl / ⌘", "K"], "Search workspace & quick commands"],
    [["J", "K"], "Next / previous lesson in player"],
    [["F"], "Toggle Focus mode in player"],
    [["T"], "Toggle Theater mode in player"],
    [["Space"], "Flip flashcard in Revision"],
    [["1", "2", "3", "4"], "Rate flashcard recall (Again → Easy)"],
    [["/"], "Quick-insert Markdown block in Notes"],
    [["⌘ / Ctrl", "S"], "Save current note or outline retry"],
    [["Esc"], "Close dialogs & menus"],
  ] as const;

  const guides = [
    {
      title: "Build a course",
      body: "Choose Create, then Create course. Add modules to group lessons. Drag a handle or use the arrow buttons to reorder items. Duplicate modules or select multiple lessons to move or remove them. Changes save immediately with conflict protection.",
    },
    {
      title: "Import from YouTube",
      body: "Paste a public playlist, Shorts, live stream, youtu.be link, or watch URL. Review availability and duplicates before importing. Without a server YouTube API key, choose Multiple playlists & videos, then Manual link entry.",
    },
    {
      title: "Learn, practice, and revise",
      body: "Open any lesson to study in the 3-pane workspace with theater mode, focus mode, timestamped notes, bookmarks, resources, and practice. Save flashcards from notes or create decks inside Revision to review with spaced repetition.",
    },
    {
      title: "Track study time",
      body: "Start a stopwatch or choose a focus interval under the lesson. Pause for interruptions and use Stop & save to log time against the starting lesson. Breaks do not add study time.",
    },
  ];

  return (
    <>
      <div className="stack !gap-1.5">
        <h1>Help &amp; Documentation</h1>
        <p className="text-sm muted">
          Guides and keyboard shortcuts to move through Currio effortlessly.
        </p>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(260px,1fr)] gap-6 items-start">
        <section className="stack !gap-2" aria-label="Guides">
          <SpringAccordion
            variant="workspace"
            defaultOpenIndex={0}
            items={guides.map((g) => ({
              title: g.title,
              content: <p className="m-0">{g.body}</p>,
            }))}
          />
        </section>
        <section className="card stack !gap-3" aria-label="Keyboard shortcuts">
          <h2>Keyboard shortcuts</h2>
          <div className="help-kbd-table">
            {shortcuts.map(([keys, desc]) => (
              <div className="help-kbd-row" key={desc}>
                <span className="text-sm">{desc}</span>
                <span className="help-kbd-keys">
                  {keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </span>
              </div>
            ))}
          </div>
          <small className="muted pt-2 border-t border-[var(--line)]">
            Embedded videos connect to YouTube.{" "}
            <a className="link inline-block" href="https://www.youtube.com/t/terms">
              YouTube Terms of Service
            </a>{" "}
            ·{" "}
            <a className="link inline-block" href="https://policies.google.com/privacy">
              Google Privacy Policy
            </a>
          </small>
        </section>
      </div>
    </>
  );
}
