import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import { Link } from "react-router-dom";
import { Pause, Play, ArrowUpRight, Check, Timer as TimerIcon } from "lucide-react";
import { EASE_CURRIO, SPRING_SNAPPY, ProgressRing } from "./Motion";
import { elapsed, paused, type StudyInterval } from "../../lib/studyClock";
import { time } from "./common";

/** Motion Primitives-inspired hairline scroll progress indicator. */
export function ScrollProgress({ className = "" }: { className?: string }) {
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });
  if (reduced) return null;
  return (
    <motion.div
      aria-hidden="true"
      className={"fx-scroll-progress " + className}
      style={{ scaleX }}
    />
  );
}

/** Motion Primitives-inspired cursor-tracking spotlight card. */
export function SpotlightCard({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "section" | "article";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const [hovering, setHovering] = useState(false);

  const onMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (reduced || !ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      x.set(e.clientX - rect.left);
      y.set(e.clientY - rect.top);
    },
    [reduced, x, y],
  );

  const bg = useTransform(
    [x, y],
    ([lx, ly]) =>
      `radial-gradient(360px circle at ${lx}px ${ly}px, color-mix(in srgb, var(--accent) 13%, transparent), transparent 62%)`,
  );

  const Component = Tag as "div";

  return (
    <Component
      ref={ref}
      className={"fx-spotlight " + className}
      onPointerEnter={() => !reduced && setHovering(true)}
      onPointerLeave={() => setHovering(false)}
      onPointerMove={onMove}
    >
      {!reduced && (
        <motion.span
          aria-hidden="true"
          className="fx-spotlight-glow"
          style={{ background: bg }}
          animate={{ opacity: hovering ? 1 : 0 }}
          transition={{ duration: 0.2 }}
        />
      )}
      <div className="fx-spotlight-content">{children}</div>
    </Component>
  );
}

/** Motion Primitives-inspired magnetic cursor pull for primary CTAs. */
export function Magnetic({
  children,
  strength = 0.18,
  className = "",
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 280, damping: 20, mass: 0.35 });
  const sy = useSpring(y, { stiffness: 280, damping: 20, mass: 0.35 });

  const onMove = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (reduced || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    x.set(dx * strength);
    y.set(dy * strength);
  };

  const onLeave = () => {
    x.set(0);
    y.set(0);
  };

  return (
    <motion.span
      ref={ref}
      className={"fx-magnetic " + className}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      style={reduced ? undefined : { x: sx, y: sy }}
    >
      {children}
    </motion.span>
  );
}

/** Motion Primitives-inspired blur-to-crisp word entrance. */
export function TextReveal({
  text,
  className = "",
  delay = 0,
}: {
  text: string;
  className?: string;
  delay?: number;
}) {
  const reduced = useReducedMotion();
  const words = text.split(" ");
  if (reduced) return <span className={className}>{text}</span>;
  return (
    <span className={className} aria-label={text}>
      {words.map((word, i) => (
        <motion.span
          key={`${word}-${i}`}
          aria-hidden="true"
          className="fx-text-word"
          initial={{ opacity: 0, y: 10, filter: "blur(6px)" }}
          animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{
            duration: 0.42,
            delay: delay + i * 0.045,
            ease: EASE_CURRIO,
          }}
        >
          {word}
          {i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </span>
  );
}

/** Motion Primitives-inspired rolling verb slot for editorial headlines. */
export function TextRoll({
  words,
  interval = 2800,
  className = "",
}: {
  words: readonly string[];
  interval?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    if (reduced || words.length <= 1) return;
    const id = window.setInterval(
      () => setIdx((prev) => (prev + 1) % words.length),
      interval,
    );
    return () => window.clearInterval(id);
  }, [reduced, words.length, interval]);

  if (reduced) return <em className={className}>{words[0]}</em>;

  return (
    <span className="fx-text-roll-wrap">
      <AnimatePresence mode="wait" initial={false}>
        <motion.em
          key={words[idx]}
          className={"fx-text-roll-item " + className}
          initial={{ y: "55%", opacity: 0, filter: "blur(4px)" }}
          animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
          exit={{ y: "-55%", opacity: 0, filter: "blur(4px)" }}
          transition={{ duration: 0.34, ease: EASE_CURRIO }}
        >
          {words[idx]}
        </motion.em>
      </AnimatePresence>
    </span>
  );
}

/** Motion Primitives-inspired odometer sliding number for timers & KPIs. */
export function SlidingNumber({
  value,
  suffix = "",
  className = "",
}: {
  value: number | string;
  suffix?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const text = String(value);
  if (reduced) {
    return (
      <span className={"tabular " + className}>
        {text}
        {suffix}
      </span>
    );
  }
  return (
    <span className={"fx-sliding-num tabular " + className} aria-label={`${text}${suffix}`}>
      {text.split("").map((ch, i) => (
        <span className="fx-digit-slot" key={`${i}-${ch}`} aria-hidden="true">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={ch}
              initial={{ y: 12, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: -12, opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE_CURRIO }}
              className="fx-digit-val"
            >
              {ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
      {suffix && <span>{suffix}</span>}
    </span>
  );
}

/** Cult UI-inspired architectural vertical hairline grid backdrop. */
export function StripeGuides({ className = "" }: { className?: string }) {
  return (
    <div className={"fx-stripe-guides " + className} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}

/** Gnani.ai-inspired live audio/focus waveform bars (only animates when active). */
export function VoiceWave({
  active = false,
  className = "",
}: {
  active?: boolean;
  className?: string;
}) {
  return (
    <span
      className={"fx-voice-wave" + (active ? " is-active" : "") + (className ? ` ${className}` : "")}
      aria-hidden="true"
    >
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

/** Motion Primitives-inspired animated border trail beam wrapper. */
export function BorderTrailCard({
  children,
  className = "",
  active = true,
}: {
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  return (
    <div className={"fx-border-trail-wrap" + (active ? " is-active" : "") + (className ? ` ${className}` : "")}>
      {children}
    </div>
  );
}

/** Watermelon UI-inspired micro-confirm copy/action button. */
export function CopyConfirmButton({
  onCopy,
  label = "Copy",
  copiedLabel = "Copied",
  className = "",
}: {
  onCopy: () => void;
  label?: string;
  copiedLabel?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={"fx-copy-btn " + className}
      onClick={() => {
        onCopy();
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        {copied ? (
          <motion.span
            key="ok"
            className="inline-flex items-center gap-1.5"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
          >
            <Check className="w-3.5 h-3.5" />
            {copiedLabel}
          </motion.span>
        ) : (
          <motion.span
            key="copy"
            className="inline-flex items-center gap-1.5"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
          >
            {label}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

function readTimerStorage(key: string): StudyInterval | null {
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
    ) {
      return s;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

/**
 * Cult UI Dynamic Island HUD for the signed-in workspace.
 * Syncs seamlessly with Timer.tsx via localStorage + custom `currio:timer-change` events.
 */
export function DynamicIsland({
  uid,
  fallbackCourseId,
}: {
  uid: string;
  fallbackCourseId?: string;
}) {
  const key = "currio:timer:" + uid;
  const [session, setSession] = useState<StudyInterval | null>(() => readTimerStorage(key));
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    const sync = () => {
      setSession(readTimerStorage(key));
      setNow(Date.now());
    };
    window.addEventListener("storage", sync);
    window.addEventListener("currio:timer-change", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("currio:timer-change", sync);
    };
  }, [key]);

  useEffect(() => {
    if (!session || session.since === null) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [session]);

  if (!session) return null;

  const ms = elapsed(session, now);
  const running = session.since !== null && ms < session.limit;
  const finished = ms >= session.limit;
  const displaySec =
    session.mode === "Stopwatch"
      ? Math.floor(ms / 1000)
      : Math.max(0, Math.ceil((session.limit - ms) / 1000));

  function updateSession(next: StudyInterval | null) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      // ignore storage errors
    }
    setSession(next);
    setNow(Date.now());
    window.dispatchEvent(new Event("currio:timer-change"));
  }

  return (
    <div className="fx-island-anchor" role="region" aria-label="Active study session">
      <motion.div
        layout
        transition={SPRING_SNAPPY}
        className={"fx-dynamic-island" + (expanded ? " is-expanded" : "")}
      >
        <button
          type="button"
          className="fx-island-trigger"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {session.mode !== "Stopwatch" ? (
            <ProgressRing
              value={Math.min(ms, session.limit)}
              max={session.limit}
              size={22}
              stroke={2.6}
              label={`${session.mode} progress`}
            >
              <span className="sr-only">{Math.round((ms / session.limit) * 100)}%</span>
            </ProgressRing>
          ) : (
            <TimerIcon className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
          )}
          <span className="fx-island-mode">{session.mode}</span>
          <VoiceWave active={running} />
          <span className="fx-island-time tabular">
            {finished ? "Done" : time(displaySec)}
          </span>
        </button>

        <AnimatePresence>
          {expanded && (
            <motion.div
              className="fx-island-actions"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.18, ease: EASE_CURRIO }}
            >
              <div className="fx-island-row">
                {!finished && (
                  <button
                    type="button"
                    className="fx-island-btn"
                    onClick={() =>
                      updateSession(
                        running
                          ? paused(session, Date.now())
                          : { ...session, since: Date.now() },
                      )
                    }
                  >
                    {running ? (
                      <>
                        <Pause className="w-3.5 h-3.5" /> Pause
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" /> Resume
                      </>
                    )}
                  </button>
                )}
                <Link
                  to={
                    session.lesson && (session.course || fallbackCourseId)
                      ? `/courses/${session.course || fallbackCourseId}/learn/${session.lesson}`
                      : "/courses"
                  }
                  className="fx-island-btn is-primary"
                  onClick={() => setExpanded(false)}
                >
                  Open lesson
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
}
