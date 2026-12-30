import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, BookOpen, CalendarDays, Compass } from "lucide-react";
import { Modal } from "../../components/ui/common";
import { Button } from "../../components/ui/button";
import { save } from "../../services/api";

const SUBJECT_CHOICES = [
  "Programming",
  "Video editing",
  "Photography",
  "Mathematics",
  "Design",
  "Languages",
  "Science",
  "Humanities",
] as const;

const DAY_LABELS = [
  { key: "1", label: "Mon" },
  { key: "2", label: "Tue" },
  { key: "3", label: "Wed" },
  { key: "4", label: "Thu" },
  { key: "5", label: "Fri" },
  { key: "6", label: "Sat" },
  { key: "0", label: "Sun" },
] as const;

export function isNewUserOnboardingPending(uid: string): boolean {
  try {
    return localStorage.getItem(`currio:new-user-onboarding:${uid}`) === "pending";
  } catch {
    return false;
  }
}

export function clearNewUserOnboarding(uid: string) {
  try {
    localStorage.setItem(`currio:new-user-onboarding:${uid}`, "done");
  } catch {
    // ignore storage errors
  }
}

export default function NewUserOnboarding({
  uid,
  onClose,
}: {
  uid: string;
  onClose: () => void;
}) {
  const nav = useNavigate();
  const reduced = useReducedMotion();
  const [step, setStep] = useState(0);
  const [subject, setSubject] = useState<string>("Programming");
  const [dailyMinutes, setDailyMinutes] = useState<number>(45);
  const [activeDays, setActiveDays] = useState<string[]>(["1", "2", "3", "4", "5"]);
  const [busy, setBusy] = useState(false);

  const detectedTz =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC";

  function skip() {
    clearNewUserOnboarding(uid);
    onClose();
  }

  function toggleDay(key: string) {
    setActiveDays((prev) =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter((d) => d !== key)
          : prev
        : [...prev, key],
    );
  }

  async function savePreferencesAndAdvance() {
    setBusy(true);
    try {
      await save(
        "settings",
        {
          daily_goal_minutes: dailyMinutes,
          timezone: detectedTz,
          preferred_subject: subject,
          study_weekdays: activeDays,
        },
        "PATCH",
        false,
      );
    } finally {
      setBusy(false);
      setStep(2);
    }
  }

  function finish(route?: string) {
    clearNewUserOnboarding(uid);
    onClose();
    if (route) nav(route);
  }

  return (
    <Modal title="Set up your workspace" close={skip}>
      <div className="stack !gap-4">
        <div className="row justify-between text-xs muted" aria-label={`Step ${step + 1} of 3`}>
          <span className="row !gap-1.5 font-medium text-[var(--text)]">
            {step === 0 && <Compass className="w-3.5 h-3.5 text-[var(--accent)]" />}
            {step === 1 && <CalendarDays className="w-3.5 h-3.5 text-[var(--accent)]" />}
            {step === 2 && <BookOpen className="w-3.5 h-3.5 text-[var(--accent)]" />}
            {step === 0
              ? "What are you learning?"
              : step === 1
                ? "Daily study pace"
                : "Add your first resource"}
          </span>
          <span className="font-mono">{step + 1} / 3</span>
        </div>

        <div className="h-1 w-full rounded-full bg-[var(--surface-secondary)] overflow-hidden">
          <div
            className="h-full bg-[var(--accent)] transition-all duration-300"
            style={{ width: `${((step + 1) / 3) * 100}%` }}
          />
        </div>

        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div
              key="step-0"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="stack !gap-3"
            >
              <p className="text-sm muted m-0">
                Choose your main focus so Currio can tailor accent cues and suggestions. You can
                mix as many subjects as you like.
              </p>
              <div className="grid grid-cols-2 gap-2">
                {SUBJECT_CHOICES.map((choice) => {
                  const active = subject === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSubject(choice)}
                      className={`row justify-between px-3 py-2.5 rounded-lg border text-sm text-left transition-colors ${
                        active
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-foreground)] font-medium"
                          : "border-[var(--line)] bg-[var(--surface)] text-[var(--text)] hover:bg-[var(--surface-secondary)]"
                      }`}
                    >
                      <span className="truncate">{choice}</span>
                      {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              <div className="row justify-between pt-2">
                <Button type="button" variant="ghost" onClick={skip}>
                  Skip for now
                </Button>
                <Button type="button" onClick={() => setStep(1)}>
                  Continue
                  <ArrowRight />
                </Button>
              </div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div
              key="step-1"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="stack !gap-3"
            >
              <p className="text-sm muted m-0">
                Set a realistic daily target. You can adjust this anytime in Settings or the
                Planner.
              </p>
              <label className="stack !gap-1">
                <span className="row justify-between text-sm">
                  <span>Daily study target</span>
                  <strong className="font-mono">{dailyMinutes} min / day</strong>
                </span>
                <input
                  type="range"
                  min={15}
                  max={180}
                  step={15}
                  value={dailyMinutes}
                  onChange={(e) => setDailyMinutes(Number(e.target.value))}
                />
              </label>
              <div className="stack !gap-1.5">
                <span className="text-xs font-medium muted">Preferred study days</span>
                <div className="grid grid-cols-7 gap-1">
                  {DAY_LABELS.map((day) => {
                    const active = activeDays.includes(day.key);
                    return (
                      <button
                        key={day.key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleDay(day.key)}
                        className={`py-2 rounded-md text-xs font-medium border transition-colors ${
                          active
                            ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-foreground)]"
                            : "border-[var(--line)] bg-[var(--surface)] text-[var(--muted)]"
                        }`}
                      >
                        {day.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <small className="muted">Detected timezone: {detectedTz}</small>
              <div className="row justify-between pt-2">
                <Button type="button" variant="ghost" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button type="button" disabled={busy} onClick={() => void savePreferencesAndAdvance()}>
                  {busy ? "Saving…" : "Save & continue"}
                  <ArrowRight />
                </Button>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div
              key="step-2"
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className="stack !gap-3"
            >
              <p className="text-sm muted m-0">
                Your workspace is ready. Start by turning a playlist into a course, or explore
                your dashboard first.
              </p>
              <div className="stack !gap-2">
                <Button type="button" onClick={() => finish("/courses/import?method=playlist")}>
                  Import a YouTube playlist
                  <ArrowRight />
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => finish("/courses/import?method=course")}
                >
                  Create a course from scratch
                </Button>
                <Button type="button" variant="ghost" onClick={() => finish()}>
                  Explore dashboard
                </Button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </Modal>
  );
}
