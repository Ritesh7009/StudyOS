import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";

const COLUMNS = [0, 1, 2, 3, 4];

export type DemoTransitionPayload = {
  href: string;
  title: string;
  subjectLabel: string;
  accent?: string;
};

const SHUTTER_EASE = [0.76, 0, 0.24, 1] as const;

/**
 * Outbound 5-column architectural shutter inspired by Skiper UI's rounded/slatted
 * curtain transitions. Sweeps upward to cover the landing page, displays the target
 * sample course briefly, then invokes `onCovered` to navigate to `/demo`.
 */
export function DemoShutterCover({
  payload,
  onCovered,
}: {
  payload: DemoTransitionPayload | null;
  onCovered: (target: DemoTransitionPayload) => void;
}) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!payload) return;
    if (reduced) {
      onCovered(payload);
      return;
    }
    const timer = window.setTimeout(() => {
      onCovered(payload);
    }, 460);
    return () => window.clearTimeout(timer);
  }, [payload, reduced, onCovered]);

  if (!payload || reduced) return null;

  return (
    <div
      className="dm-shutter-overlay"
      aria-hidden="true"
      style={{ ["--dm-shutter-accent" as string]: payload.accent || "#315fad" }}
    >
      <div className="dm-shutter-cols">
        {COLUMNS.map((idx) => (
          <motion.div
            key={idx}
            className="dm-shutter-col"
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{
              duration: 0.34,
              delay: idx * 0.032,
              ease: SHUTTER_EASE,
            }}
            style={{ transformOrigin: "bottom center" }}
          />
        ))}
      </div>

      <motion.div
        className="dm-shutter-label"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="dm-shutter-kicker">{payload.subjectLabel}</span>
        <strong className="dm-shutter-title">{payload.title}</strong>
        <span className="dm-shutter-rule" />
      </motion.div>
    </div>
  );
}

/**
 * Inbound parting shutter inside `/demo`. Renders only when navigating in from a
 * landing CTA with `state.revealDemo === true` and reduced motion is off.
 * Unmounts cleanly once the columns finish lifting off-screen.
 */
export function DemoShutterReveal({
  active,
  title,
  subjectLabel,
  accent,
}: {
  active: boolean;
  title: string;
  subjectLabel: string;
  accent?: string;
}) {
  const reduced = useReducedMotion();
  const [visible, setVisible] = useState(active && !reduced);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => setVisible(false), 660);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible || reduced) return null;

  return (
    <div
      className="dm-shutter-overlay is-reveal"
      aria-hidden="true"
      style={{ ["--dm-shutter-accent" as string]: accent || "#315fad" }}
    >
      <div className="dm-shutter-cols">
        {COLUMNS.map((idx) => (
          <motion.div
            key={idx}
            className="dm-shutter-col"
            initial={{ scaleY: 1 }}
            animate={{ scaleY: 0 }}
            transition={{
              duration: 0.42,
              delay: 0.08 + idx * 0.042,
              ease: SHUTTER_EASE,
            }}
            style={{ transformOrigin: "top center" }}
          />
        ))}
      </div>

      <motion.div
        className="dm-shutter-label"
        initial={{ opacity: 1, y: 0 }}
        animate={{ opacity: 0, y: -14 }}
        transition={{ duration: 0.24, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="dm-shutter-kicker">{subjectLabel}</span>
        <strong className="dm-shutter-title">{title}</strong>
        <span className="dm-shutter-rule" />
      </motion.div>
    </div>
  );
}
