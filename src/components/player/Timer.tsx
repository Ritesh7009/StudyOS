import { useEffect, useState } from "react";
import { Timer as Clock } from "lucide-react";
import { toast } from "sonner";
import { save, useAuth } from "../../services/api";
import { Button } from "../ui/button";
import { time } from "../ui/common";
import { day } from "../../features/planner/Planner";
import { confirmDialog } from "../../stores/confirm";
import {
  elapsed,
  paused,
  type IntervalMode,
  type StudyInterval,
} from "../../lib/studyClock";

function read(key: string): StudyInterval | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) || "null");
    if (
      s &&
      typeof s.id === "string" &&
      typeof s.lesson === "string" &&
      ["Stopwatch", "Focus", "Break"].includes(s.mode) &&
      s.limit > 0 &&
      s.limit <= 86400000 &&
      Number.isFinite(s.accumulated) &&
      (s.since === null || Number.isFinite(s.since))
    )
      return s;
  } catch {
    /* Storage may be unavailable in private windows. */
  }
  return null;
}
export default function Timer({ lesson }: { lesson: string }) {
  const key = useAuth((s) => "currio:timer:" + s.user?.id);
  const [session, set] = useState(() => read(key));
  const [mode, choose] = useState<IntervalMode>("Stopwatch");
  const [minutes, configure] = useState({ Focus: "25", Break: "5" });
  const [now, tick] = useState(Date.now);
  const [busy, wait] = useState(false);
  const duration = mode === "Stopwatch" ? 1440 : Number(minutes[mode]);
  const ms = session ? elapsed(session, now) : 0;
  const finished = session && ms >= session.limit;
  const seconds = Math.floor(ms / 1000);

  function update(next: StudyInterval | null) {
    tick(Date.now());
    set(next);
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      toast.warning("Timer changes are only available on this page.");
    }
  }
  useEffect(() => {
    function sync(e: StorageEvent) {
      if (e.key === key || !e.key) {
        set(read(key));
        tick(Date.now());
      }
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key]);
  useEffect(() => {
    if (!session || session.since === null || finished) return;
    const interval = setInterval(() => tick(Date.now()), 500);
    return () => clearInterval(interval);
  }, [session, finished]);
  function start() {
    const n = Date.now();
    update({
      id: crypto.randomUUID(),
      lesson,
      date: day(new Date(n)),
      mode,
      limit: duration * 60000,
      accumulated: 0,
      since: n,
    });
  }
  async function record(s: StudyInterval) {
    const stop = paused(s, Date.now());
    update(stop);
    wait(true);
    try {
      if (
        await save("sessions", {
          timer_id: s.id,
          date: s.date,
          lesson_id: s.lesson,
          seconds: Math.floor(stop.accumulated / 1000),
        })
      ) {
        if (!read(key) || read(key)?.id === s.id) update(null);
        choose("Break");
        toast.success("Study session recorded");
      }
    } finally {
      wait(false);
    }
  }
  async function reset(s: StudyInterval) {
    if (
      s.mode !== "Break" &&
      elapsed(s, Date.now()) >= 1000 &&
      !(await confirmDialog({
        title: "Reset timer?",
        description: "Discard this unrecorded study time?",
        confirmLabel: "Reset timer",
        destructive: true,
      }))
    )
      return;
    update(null);
    choose(s.mode === "Break" ? "Focus" : s.mode);
  }
  return (
    <section className="row wrap study-clock" aria-label="Study timer">
      <Clock aria-hidden="true" />
      {!session ? (
        <>
          <select
            aria-label="Timer mode"
            value={mode}
            onChange={(e) => choose(e.target.value as IntervalMode)}
          >
            <option>Stopwatch</option>
            <option>Focus</option>
            <option>Break</option>
          </select>
          {mode !== "Stopwatch" && (
            <label className="row">
              <input
                type="number"
                aria-label="Interval minutes"
                min="1"
                max="180"
                value={minutes[mode]}
                onChange={(e) =>
                  configure({ ...minutes, [mode]: e.target.value })
                }
              />{" "}
              min
            </label>
          )}
          <Button
            variant="secondary"
            disabled={
              mode !== "Stopwatch" &&
              (!Number.isInteger(duration) || duration < 1 || duration > 180)
            }
            onClick={start}
          >
            {mode === "Break" ? "Start break" : "Start study timer"}
          </Button>
        </>
      ) : (
        <>
          <strong className="tabular" role="timer">
            {session.mode} ·{" "}
            {time(
              session.mode === "Stopwatch"
                ? seconds
                : Math.ceil((session.limit - ms) / 1000),
            )}
          </strong>
          {finished ? (
            <span role="status">{session.mode} complete</span>
          ) : (
            <Button
              disabled={busy}
              variant="secondary"
              onClick={() =>
                update(
                  session.since === null
                    ? { ...session, since: Date.now() }
                    : paused(session, Date.now()),
                )
              }
            >
              {session.since === null ? "Resume timer" : "Pause timer"}
            </Button>
          )}
          {session.mode !== "Break" && (
            <Button
              disabled={busy || seconds < 1}
              onClick={() => record(session)}
            >
              Stop &amp; save
            </Button>
          )}
          <Button
            disabled={busy}
            variant="ghost"
            onClick={() => reset(session)}
          >
            {session.mode === "Break" ? "End break" : "Reset"}
          </Button>
          {session.lesson !== lesson && session.mode !== "Break" && (
            <small>
              Time will be credited to the lesson where you started.
            </small>
          )}
        </>
      )}
    </section>
  );
}
