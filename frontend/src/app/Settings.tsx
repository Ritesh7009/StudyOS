import { toast } from "sonner";
import {
  useAuth,
  save,
  api,
  accept,
  download,
  type Session,
} from "../services/api";
import { useData } from "../services/api";
import { Button } from "../components/ui/button";
import { values, Loading, Theme } from "../components/ui/common";
import type { Prefs } from "../features/planner/Planner";
export default function Settings() {
  const user = useAuth((s) => s.user)!,
    { data, error } = useData<Prefs>("preferences");
  return (
    <>
      <h1>Settings</h1>
      <div className="pair">
        <form
          className="stack card"
          onSubmit={async (e) => {
            e.preventDefault();
            const d = values(e.currentTarget),
              out = await save<Session>(
                "users/me",
                { ...d, password: d.password || null },
                "PATCH",
              );
            if (out) {
              accept(out);
              toast.success("Profile updated");
            }
          }}
        >
          <h2>Profile</h2>
          <p>{user.demo ? "Temporary demo account" : user.email}</p>
          <label>
            Name
            <input name="name" defaultValue={user.name} required />
          </label>
          {!user.demo && (
            <>
              <label>
                Current password
                <input
                  name="current_password"
                  type="password"
                  autoComplete="current-password"
                />
              </label>
              <label>
                New password
                <input
                  name="password"
                  minLength={8}
                  type="password"
                  autoComplete="new-password"
                />
              </label>
            </>
          )}
          <Button>Update profile</Button>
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
            <Button>Save preferences</Button>
          </form>
        ) : (
          <Loading error={error} />
        )}
      </div>
      <div className="row wrap">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              download("studyos-personal.json", await api("users/me/export"));
            } catch (e) {
              toast.error(String(e));
            }
          }}
        >
          Export personal data
        </Button>
        <Button
          variant="destructive"
          onClick={async () => {
            if (
              confirm(
                "Permanently delete your account and all learning data?",
              ) &&
              (await save("users/me", undefined, "DELETE", false))
            ) {
              accept();
              location.replace("/");
            }
          }}
        >
          Delete account
        </Button>
      </div>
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
          a handle or use the arrow buttons to reorder items. Select lessons to
          move them to another module. Order changes save immediately.
        </p>
        <h2>Import from YouTube</h2>
        <p>
          Paste a public playlist or a list of video links. Review availability
          and duplicates before importing. Without a server API key, choose
          Manual mode to enter one video at a time.
        </p>
        <h2>Learn and review</h2>
        <p>
          Start a lesson, open My Notes and add a timestamp. Select the saved
          timestamp to jump back. Mark lessons complete when ready. Use Settings
          to change automatic completion and daily targets.
        </p>
        <h2>Shortcuts and privacy</h2>
        <p>
          Press Ctrl or Cmd + K for search and commands. Escape closes dialogs.
          Only mark notes for offline use on a trusted device. Sign out to
          remove local copies. Embedded videos connect to YouTube.
        </p>
        <a className="link" href="https://www.youtube.com/t/terms">
          YouTube Terms of Service
        </a>
        <a className="link" href="https://policies.google.com/privacy">
          Google Privacy Policy
        </a>
      </article>
    </>
  );
}
