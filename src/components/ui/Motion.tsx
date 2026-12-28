import {
  type ReactNode,
  useRef,
  useState,
  useEffect,
  useCallback,
} from "react";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
} from "motion/react";

export const EASE_CURRIO = [0.16, 1, 0.3, 1] as const;

export const SPRING_SNAPPY = {
  type: "spring" as const,
  stiffness: 420,
  damping: 32,
  mass: 0.7,
};

export const SPRING_CARD = {
  type: "spring" as const,
  stiffness: 260,
  damping: 26,
  mass: 0.9,
};

function useCanTilt() {
  const reduced = useReducedMotion();
  const [finePointer, setFinePointer] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine)");
    setFinePointer(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setFinePointer(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return !reduced && finePointer;
}

export function TiltStage({
  children,
  className = "",
  maxRotate = 5,
  perspective = 1200,
  glare = true,
}: {
  children: ReactNode;
  className?: string;
  maxRotate?: number;
  perspective?: number;
  glare?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const canTilt = useCanTilt();
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useMotionValue(0);

  const rotateX = useSpring(
    useTransform(rawY, [-0.5, 0.5], [maxRotate, -maxRotate]),
    { stiffness: 220, damping: 24 },
  );
  const rotateY = useSpring(
    useTransform(rawX, [-0.5, 0.5], [-maxRotate, maxRotate]),
    { stiffness: 220, damping: 24 },
  );
  const smoothGlareOpacity = useSpring(glareOpacity, {
    stiffness: 180,
    damping: 26,
  });
  const glareBg = useTransform(
    [glareX, glareY],
    ([x, y]) =>
      `radial-gradient(circle at ${x}% ${y}%, color-mix(in srgb, var(--accent) 18%, white 10%), transparent 58%)`,
  );

  const onMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!canTilt || !ref.current) return;
      const rect = ref.current.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      rawX.set(nx);
      rawY.set(ny);
      glareX.set(((e.clientX - rect.left) / rect.width) * 100);
      glareY.set(((e.clientY - rect.top) / rect.height) * 100);
      glareOpacity.set(0.42);
    },
    [canTilt, rawX, rawY, glareX, glareY, glareOpacity],
  );

  const onLeave = useCallback(() => {
    rawX.set(0);
    rawY.set(0);
    glareOpacity.set(0);
  }, [rawX, rawY, glareOpacity]);

  return (
    <div
      ref={ref}
      className={"tilt-stage " + className}
      style={{ perspective }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      <motion.div
        className="tilt-inner"
        style={
          canTilt
            ? {
                rotateX,
                rotateY,
                transformStyle: "preserve-3d",
              }
            : undefined
        }
      >
        {children}
        {glare && canTilt && (
          <motion.div
            aria-hidden="true"
            className="tilt-glare"
            style={{
              background: glareBg,
              opacity: smoothGlareOpacity,
            }}
          />
        )}
      </motion.div>
    </div>
  );
}

export function RevealSection({
  children,
  className = "",
  delay = 0,
  y = 18,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: 0.48, delay, ease: EASE_CURRIO }}
    >
      {children}
    </motion.div>
  );
}

export function FlipCard({
  flipped,
  front,
  back,
  className = "",
  onToggle,
}: {
  flipped: boolean;
  front: ReactNode;
  back: ReactNode;
  className?: string;
  onToggle?: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <div className={"flip-perspective " + className}>
      <motion.div
        className="flip-inner"
        initial={false}
        animate={{ rotateY: reduced ? 0 : flipped ? 180 : 0 }}
        transition={reduced ? { duration: 0 } : SPRING_CARD}
        onClick={onToggle}
        role={onToggle ? "button" : undefined}
        tabIndex={onToggle ? 0 : undefined}
        aria-pressed={onToggle ? flipped : undefined}
        onKeyDown={
          onToggle
            ? (e) => {
                if (
                  e.target === e.currentTarget &&
                  (e.key === "Enter" || e.key === " ")
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggle();
                }
              }
            : undefined
        }
      >
        <div
          className={"flip-face flip-front" + (flipped && reduced ? " hidden" : "")}
          aria-hidden={flipped || undefined}
          inert={flipped || undefined}
        >
          {front}
        </div>
        <div
          className={"flip-face flip-back" + (!flipped && reduced ? " hidden" : "")}
          style={reduced ? { transform: "none" } : undefined}
          aria-hidden={!flipped || undefined}
          inert={!flipped || undefined}
        >
          {flipped ? back : null}
        </div>
      </motion.div>
    </div>
  );
}

export function ProgressRing({
  value,
  max = 100,
  size = 56,
  stroke = 4.5,
  label,
  children,
  className = "",
}: {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  label?: string;
  children?: ReactNode;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(1, value / safeMax));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;

  return (
    <div
      className={"progress-ring " + className}
      style={{ width: size, height: size }}
      role="progressbar"
      aria-valuenow={Math.round(pct * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--edge)"
          strokeOpacity="0.6"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={reduced ? { strokeDashoffset: c * (1 - pct) } : { strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={reduced ? { duration: 0 } : { duration: 0.72, ease: EASE_CURRIO }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="progress-ring-label">{children ?? `${Math.round(pct * 100)}%`}</div>
    </div>
  );
}
