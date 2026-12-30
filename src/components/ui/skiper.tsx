import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { EASE_CURRIO, SPRING_SNAPPY } from "./Motion";

/* ── View Transitions API Theme Switch (skiper26 pattern) ─────────────────── */
type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => {
    ready: Promise<void>;
    finished: Promise<void>;
  };
};

export function runThemeViewTransition(
  apply: () => void,
  origin?: { clientX: number; clientY: number } | null,
) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    apply();
    return;
  }
  const prefersReduced = window.matchMedia?.(
    "(prefers-reduced-motion: reduce)",
  ).matches;
  const doc = document as ViewTransitionDoc;
  if (prefersReduced || typeof doc.startViewTransition !== "function") {
    apply();
    return;
  }
  const x = origin?.clientX ?? window.innerWidth * 0.5;
  const y = origin?.clientY ?? 32;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const transition = doc.startViewTransition(() => {
    apply();
  });
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 380,
          easing: "cubic-bezier(0.16, 1, 0.3, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {
      // Ignore transition cancellation when switching rapidly
    });
}

/* ── Animated Icons (skiper42 pattern) ────────────────────────────────────── */
export function AnimatedSidebarGlyph({
  compact = false,
}: {
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="fx-anim-icon"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2.5" />
      <motion.line
        y1="3"
        y2="21"
        initial={false}
        animate={{ x1: compact ? 7.5 : 9.5, x2: compact ? 7.5 : 9.5 }}
        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
      />
      <motion.path
        d={compact ? "M12.5 9.5l2.5 2.5-2.5 2.5" : "M15 9.5l-2.5 2.5 2.5 2.5"}
        initial={false}
        animate={{ x: compact ? 0.5 : -0.5, opacity: compact ? 0.95 : 0.72 }}
        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
      />
    </svg>
  );
}

export function AnimatedLockGlyph({
  unlocked = false,
  className = "",
}: {
  unlocked?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={"fx-anim-icon " + className}
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" rx="2.5" />
      <motion.path
        d="M8 10V7a4 4 0 0 1 8 0v3"
        initial={false}
        animate={{
          y: unlocked ? -2.2 : 0,
          rotate: unlocked ? -12 : 0,
        }}
        style={{ originX: "16px", originY: "10px" }}
        transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
      />
      <circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function AnimatedBookmarkGlyph({
  saved = false,
  className = "",
}: {
  saved?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.svg
      viewBox="0 0 24 24"
      fill={saved ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={"fx-anim-icon " + className}
      aria-hidden="true"
      initial={false}
      animate={
        reduced
          ? undefined
          : saved
            ? { scale: [1, 1.18, 1], y: [0, -1.5, 0] }
            : { scale: 1, y: 0 }
      }
      transition={{ duration: 0.28, ease: EASE_CURRIO }}
    >
      <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4V4.5Z" />
    </motion.svg>
  );
}

/* ── Spring Accordion (skiper103 pattern) ─────────────────────────────────── */
export type AccordionEntry = {
  id?: string;
  title: string;
  content: ReactNode;
};

export function SpringAccordion({
  items,
  defaultOpenIndex = null,
  variant = "workspace",
  className = "",
}: {
  items: AccordionEntry[];
  defaultOpenIndex?: number | null;
  variant?: "editorial" | "workspace";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const baseId = useId();
  const [openIndex, setOpenIndex] = useState<number | null>(defaultOpenIndex);

  return (
    <div
      className={
        `fx-accordion fx-accordion-${variant}` +
        (className ? ` ${className}` : "")
      }
    >
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        const triggerId = `${baseId}-t-${idx}`;
        const panelId = `${baseId}-p-${idx}`;
        return (
          <div
            key={item.id ?? item.title}
            className={"fx-accordion-item" + (isOpen ? " is-open" : "")}
          >
            <button
              id={triggerId}
              type="button"
              className="fx-accordion-trigger"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
            >
              <span>{item.title}</span>
              <motion.span
                className="fx-accordion-chevron"
                aria-hidden="true"
                initial={false}
                animate={{ rotate: isOpen ? 180 : 0 }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 360, damping: 28 }
                }
              >
                <ChevronDown />
              </motion.span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className="fx-accordion-panel"
                  initial={reduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
                  animate={
                    reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }
                  }
                  exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { duration: 0.24, ease: EASE_CURRIO }
                  }
                >
                  <div className="fx-accordion-body">{item.content}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );
}

/* ── ExpandOnHover Showcase Rail (skiper52 / skiper53 pattern) ────────────── */
export type ExpandShowcaseItem = {
  id: string;
  title: string;
  kicker: string;
  copy: string;
  meta: string;
  accent: string;
};

export function ExpandOnHoverRail({
  items,
  className = "",
}: {
  items: ExpandShowcaseItem[];
  className?: string;
}) {
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");

  return (
    <div
      className={"fx-expand-rail" + (className ? ` ${className}` : "")}
      role="list"
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="listitem"
            aria-expanded={isActive}
            onPointerEnter={(e) => {
              if (e.pointerType !== "touch") setActiveId(item.id);
            }}
            onFocus={() => setActiveId(item.id)}
            onClick={() => setActiveId(item.id)}
            className={"fx-expand-card" + (isActive ? " is-active" : "")}
            style={{ ["--expand-accent" as string]: item.accent }}
          >
            <span className="fx-expand-bar" aria-hidden="true" />
            <span className="fx-expand-head">
              <span className="fx-expand-kicker">{item.kicker}</span>
              <h3>{item.title}</h3>
            </span>
            <p className="fx-expand-copy">{item.copy}</p>
            <small className="fx-expand-meta font-mono">{item.meta}</small>
          </button>
        );
      })}
    </div>
  );
}

/* ── Expandable Tabs Navigation (skiper96 pattern) ────────────────────────── */
export type ExpandableTabItem<T extends string> = {
  id: T;
  label: string;
  icon: LucideIcon;
};

export function ExpandableTabs<T extends string>({
  items,
  value,
  onChange,
  ariaLabel,
  layoutId = "fx-expand-tab-bg",
  className = "",
}: {
  items: readonly ExpandableTabItem<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  layoutId?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextIdx = (idx + delta + items.length) % items.length;
    onChange(items[nextIdx].id);
    const buttons = e.currentTarget
      .closest('[role="tablist"]')
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    buttons?.[nextIdx]?.focus();
  };

  return (
    <div
      className={"fx-expand-tabs" + (className ? ` ${className}` : "")}
      role="tablist"
      aria-label={ariaLabel}
    >
      {items.map((item, idx) => {
        const IconComp = item.icon;
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={item.label}
            tabIndex={active ? 0 : -1}
            className={"fx-expand-tab" + (active ? " is-active" : "")}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="fx-expand-tab-bg"
                transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <IconComp className="fx-expand-tab-icon" aria-hidden="true" />
            <AnimatePresence initial={false}>
              {active && (
                <motion.span
                  className="fx-expand-tab-label"
                  initial={
                    reduced ? { opacity: 1 } : { opacity: 0, width: 0 }
                  }
                  animate={
                    reduced ? { opacity: 1 } : { opacity: 1, width: "auto" }
                  }
                  exit={reduced ? { opacity: 0 } : { opacity: 0, width: 0 }}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { duration: 0.2, ease: EASE_CURRIO }
                  }
                >
                  {item.label}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}

/* ── Swipe Card Deck Wrapper (skiper48 pattern) ───────────────────────────── */
export function SwipeCardDeck({
  cardKey,
  depth = 1,
  canSwipe = false,
  exitDir = -1,
  onSwipeLeft,
  onSwipeRight,
  children,
}: {
  cardKey: string;
  depth?: number;
  canSwipe?: boolean;
  exitDir?: -1 | 1;
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const dragX = useMotionValue(0);
  const dragRotate = useTransform(dragX, [-220, 0, 220], [-6, 0, 6]);
  const hintOpacityLeft = useTransform(dragX, [-110, -28, 0], [1, 0.4, 0]);
  const hintOpacityRight = useTransform(dragX, [0, 28, 110], [0, 0.4, 1]);

  return (
    <div className="deck-3d-wrap">
      {depth > 2 && (
        <div className="deck-stack-layer deck-stack-2" aria-hidden="true" />
      )}
      {depth > 1 && (
        <div className="deck-stack-layer deck-stack-1" aria-hidden="true" />
      )}
      <AnimatePresence mode="wait">
        <motion.div
          key={cardKey}
          className="deck-swipe-front"
          style={reduced ? undefined : { x: dragX, rotate: dragRotate }}
          drag={canSwipe && !reduced ? "x" : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.42}
          onDragEnd={(_, info) => {
            if (!canSwipe) return;
            if (info.offset.x > 105 && onSwipeRight) onSwipeRight();
            else if (info.offset.x < -105 && onSwipeLeft) onSwipeLeft();
          }}
          initial={
            reduced ? false : { opacity: 0, y: 14, scale: 0.985 }
          }
          animate={{ opacity: 1, y: 0, scale: 1, x: 0, rotate: 0 }}
          exit={
            reduced
              ? { opacity: 0 }
              : {
                  opacity: 0,
                  x: exitDir * 56,
                  rotate: exitDir * 3.5,
                  scale: 0.96,
                }
          }
          transition={{ duration: reduced ? 0 : 0.24, ease: EASE_CURRIO }}
        >
          {canSwipe && !reduced && (
            <>
              <motion.span
                aria-hidden="true"
                className="deck-swipe-badge is-good"
                style={{ opacity: hintOpacityRight }}
              >
                Good
              </motion.span>
              <motion.span
                aria-hidden="true"
                className="deck-swipe-badge is-again"
                style={{ opacity: hintOpacityLeft }}
              >
                Again
              </motion.span>
            </>
          )}
          {children}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/* ── Auto Scale / Smooth Caret Input (skiper105 / skiper106 pattern) ──────── */
export function AutoScaleInput({
  value,
  onChange,
  showPastedFeedback = true,
  className = "",
  leadingIcon,
  ...rest
}: Omit<ComponentPropsWithoutRef<"input">, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  showPastedFeedback?: boolean;
  leadingIcon?: ReactNode;
}) {
  const [pasted, setPasted] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handlePaste = useCallback(() => {
    if (!showPastedFeedback) return;
    setPasted(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setPasted(false), 1500);
  }, [showPastedFeedback]);

  const filled = value.length > 0;

  return (
    <span
      className={
        "fx-autoscale-input" +
        (filled ? " is-filled" : "") +
        (className ? ` ${className}` : "")
      }
    >
      {leadingIcon && (
        <span className="fx-autoscale-icon" aria-hidden="true">
          {leadingIcon}
        </span>
      )}
      <input
        {...rest}
        value={value}
        onPaste={handlePaste}
        onChange={(e) => onChange(e.target.value)}
      />
      <AnimatePresence>
        {pasted && (
          <motion.span
            className="fx-paste-ok"
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.16, ease: EASE_CURRIO }}
            aria-live="polite"
          >
            <Check aria-hidden="true" />
            Pasted
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/* ── Scroll Reveal Grid Card (skiper104 pattern) ──────────────────────────── */
export function ScrollRevealItem({
  index = 0,
  className = "",
  children,
}: {
  index?: number;
  className?: string;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  if (reduced) return <div className={className}>{children}</div>;
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{
        duration: 0.32,
        delay: Math.min(index, 6) * 0.04,
        ease: EASE_CURRIO,
      }}
    >
      {children}
    </motion.div>
  );
}
