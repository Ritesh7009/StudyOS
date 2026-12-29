import { useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { Bell } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Icon, Modal } from "../ui/common";
import { useData } from "../../services/api";
import { effectiveDesktopAlerts } from "../../lib/storage";
import { activeSchedule, dueReminders, timeLabel, type ReminderTask } from "../../lib/studySchedule";

type Task = ReminderTask & { course_id?: string | null; lesson_id?: string | null };
const storageKey = (uid: string) => "currio:study-reminders:" + uid;

function storedEnabled(uid: string) {
  try {
    return localStorage.getItem(storageKey(uid) + ":desktop") === "1";
  } catch {
    return false;
  }
}

function readNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof Notification === "undefined") return "unsupported";
  return Notification.permission;
}

export default function StudyReminders({ uid }: { uid: string }) {
  const query = useData<Task[]>("tasks");
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const [desktopPref, setDesktopPref] = useState(() => storedEnabled(uid));
  const [permission, setPermission] = useState(readNotificationPermission);
  const sent = useRef(new Set<string>());
  const desktopActive = effectiveDesktopAlerts(desktopPref, permission);

  useEffect(() => {
    setDesktopPref(storedEnabled(uid));
    setPermission(readNotificationPermission());
  }, [uid]);

  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      setPermission(readNotificationPermission());
    };
    const timer = setInterval(tick, 30000);
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, []);

  useEffect(() => {
    if (open) setPermission(readNotificationPermission());
  }, [open]);

  useEffect(() => {
    if (!query.data) return;
    let cancelled = false;
    const due = dueReminders(query.data, now);
    function show(entry: (typeof due)[number]) {
      if (cancelled || sent.current.has(entry.key) || Date.now() >= entry.end) return;
      const hidden = document.visibilityState === "hidden";
      const desktopAllowed = effectiveDesktopAlerts(desktopPref, readNotificationPermission());
      if (hidden && !desktopAllowed) return;
      sent.current.add(entry.key);
      const k = storageKey(uid) + ":sent";
      try {
        const previous = JSON.parse(localStorage.getItem(k) || "{}") as Record<string, number>;
        if (previous[entry.key]) return;
        const fresh = Object.fromEntries(
          Object.entries(previous).filter(([, expiry]) => expiry > Date.now()),
        );
        localStorage.setItem(k, JSON.stringify({ ...fresh, [entry.key]: entry.end + 86400000 }));
      } catch {
        /* session-only dedup if storage unavailable */
      }
      const title =
        entry.start <= now ? "Study time: " + entry.task.title : "Coming up: " + entry.task.title;
      toast.info(title, { description: timeLabel(entry.task), duration: 10000 });
      if (hidden && desktopAllowed) {
        try {
          const n = new Notification(title, { body: timeLabel(entry.task), tag: entry.key });
          n.onclick = () => {
            window.focus();
            n.close();
          };
        } catch {
          /* app alert remains available */
        }
      }
    }
    for (const entry of due) {
      if (typeof navigator.locks?.request === "function") {
        void navigator.locks
          .request(storageKey(uid) + ":claim", () => show(entry))
          .catch(() => show(entry));
      } else show(entry);
    }
    return () => {
      cancelled = true;
    };
  }, [query.data, now, desktopPref, uid]);

  const upcoming = activeSchedule(query.data || [], now);
  const active = upcoming.filter((x) => x.start <= now).length;

  return (
    <>
      <Icon
        title={active ? "Study reminders: session in progress" : "Study reminders"}
        onClick={() => setOpen(true)}
      >
        <Bell />
      </Icon>
      {open && (
        <Modal title="Study reminders" close={() => setOpen(false)}>
          <div className="stack">
            <p className="text-sm">
              Reminders appear while Currio is open. Export your planner to a calendar for alarms
              when Currio is closed. Desktop delivery depends on browser support and permission.
            </p>
            {desktopPref && permission === "denied" && (
              <p role="status" className="text-sm muted">
                Desktop notifications are currently blocked in your browser settings. In-app
                reminders remain active.
              </p>
            )}
            <Button
              variant="secondary"
              onClick={async () => {
                if (desktopActive) {
                  setDesktopPref(false);
                  try {
                    localStorage.removeItem(storageKey(uid) + ":desktop");
                  } catch {
                    /* session-only */
                  }
                  return;
                }
                if (typeof Notification === "undefined") {
                  setPermission("unsupported");
                  toast.error("This browser does not support desktop notifications.");
                  return;
                }
                try {
                  const result = await Notification.requestPermission();
                  setPermission(result);
                  if (result !== "granted") {
                    toast.error(
                      "Notification permission was not granted. In-app reminders still work.",
                    );
                    return;
                  }
                  setDesktopPref(true);
                  try {
                    localStorage.setItem(storageKey(uid) + ":desktop", "1");
                  } catch {
                    /* session-only */
                  }
                } catch {
                  toast.error("Desktop notifications are unavailable here.");
                }
              }}
            >
              {desktopActive ? "Disable desktop alerts" : "Enable desktop alerts"}
            </Button>
            <h3>Next 24 hours</h3>
            {query.error ? (
              <p role="alert">Couldn't load your schedule.</p>
            ) : !query.data ? (
              <p>Loading schedule…</p>
            ) : !upcoming.length ? (
              <p>No timed study blocks in the next 24 hours.</p>
            ) : (
              upcoming.map(({ task, start }) => (
                <div className="line row" key={task.id}>
                  <div className="grow min-w-0">
                    <strong className="text-sm">{task.title}</strong>
                    <small className="block">
                      {task.date} · {timeLabel(task)}
                    </small>
                    <small>
                      {start <= now
                        ? "In progress"
                        : task.reminderMinutes == null
                          ? "No reminder set"
                          : "Reminder " + task.reminderMinutes + " min before"}
                    </small>
                  </div>
                  <Button variant="secondary" asChild>
                    <Link
                      onClick={() => setOpen(false)}
                      to={
                        task.course_id
                          ? "/courses/" + task.course_id + "/learn/" + (task.lesson_id || "current")
                          : "/planner"
                      }
                    >
                      {task.course_id ? "Study" : "Planner"}
                    </Link>
                  </Button>
                </div>
              ))
            )}
            <Button asChild>
              <Link to="/planner" onClick={() => setOpen(false)}>
                Open study planner
              </Link>
            </Button>
          </div>
        </Modal>
      )}
    </>
  );
}
