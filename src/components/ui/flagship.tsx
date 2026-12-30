import {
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
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "motion/react";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { EASE_CURRIO, SPRING_CARD, SPRING_SNAPPY } from "./Motion";

/* ── 1. Labeled Progress Indicator (Watermelon UI) ────────────────────────── */
export function LabeledProgressBar({
  value,
  max = 100,
  label,
  displayValue,
  ariaLabel = "Progress",
  className = "",
  compact = false,
}: {
  value: number;
  max?: number;
  label?: string;
  displayValue?: string;
  ariaLabel?: string;
  className?: string;
  compact?: boolean;
}) {
  const reduced = useReducedMotion();
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  const text = displayValue ?? `${Math.round(pct)}%`;
  const clampedLabelLeft = Math.max(0, Math.min(100, pct));

  return (
    <div
      className={
        "fl-progress" +
        (compact ? " is-compact" : "") +
        (className ? ` ${className}` : "")
      }
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="fl-progress-head">
        {label ? <span className="fl-progress-caption truncate">{label}</span> : null}
        <span
          className="fl-progress-floating-val tabular"
          style={
            !compact
              ? {
                  marginLeft: `clamp(0px, calc(${clampedLabelLeft}% - 18px), calc(100% - 36px))`,
                }
              : undefined
          }
        >
          {text}
        </span>
      </div>
      <div className="fl-progress-track">
        <motion.div
          className="fl-progress-fill"
          initial={reduced ? { scaleX: pct / 100 } : { scaleX: 0 }}
          animate={{ scaleX: pct / 100 }}
          transition={
            reduced ? { duration: 0 } : { duration: 0.56, ease: EASE_CURRIO }
          }
        />
      </div>
    </div>
  );
}

/* ── 2. Number Flow / Rolling Digits (skiper69 / skiper37) ────────────────── */
export function NumberFlow({
  value,
  prefix = "",
  suffix = "",
  decimals = 0,
  className = "",
}: {
  value: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const formatted =
    decimals > 0
      ? value.toFixed(decimals)
      : Number.isFinite(value)
        ? Math.round(value).toLocaleString()
        : "0";
  const label = `${prefix}${formatted}${suffix}`;

  if (reduced) {
    return <span className={"tabular " + className}>{label}</span>;
  }

  return (
    <span className={"fl-numflow tabular " + className} aria-label={label}>
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      {formatted.split("").map((char, idx) => (
        <span className="fl-numflow-slot" key={`slot-${idx}`} aria-hidden="true">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={char}
              className="fl-numflow-digit"
              initial={{ y: "0.75em", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "-0.75em", opacity: 0 }}
              transition={{ duration: 0.24, ease: EASE_CURRIO }}
            >
              {char}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
    </span>
  );
}

/* ── 3. Floating Label Input (Watermelon UI) ──────────────────────────────── */
export function FloatingInput({
  label,
  leadingIcon,
  trailing,
  className = "",
  id: explicitId,
  placeholder = " ",
  ...props
}: ComponentPropsWithoutRef<"input"> & {
  label: string;
  leadingIcon?: ReactNode;
  trailing?: ReactNode;
}) {
  const autoId = useId();
  const id = explicitId || autoId;

  return (
    <div
      className={
        "fl-float-field" +
        (leadingIcon ? " has-leading" : "") +
        (trailing ? " has-trailing" : "") +
        (className ? ` ${className}` : "")
      }
    >
      {leadingIcon ? (
        <span className="fl-float-leading" aria-hidden="true">
          {leadingIcon}
        </span>
      ) : null}
      <input
        id={id}
        placeholder={placeholder}
        className="fl-float-input"
        {...props}
      />
      <label htmlFor={id} className="fl-float-label">
        {label}
      </label>
      {trailing ? <span className="fl-float-trailing">{trailing}</span> : null}
    </div>
  );
}

/* ── 4. Fluid / Continuous Tabs (Watermelon UI) ───────────────────────────── */
export type FluidTabOption<T extends string> = {
  value: T;
  label: string;
  count?: number;
};

export function FluidTabs<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  layoutId = "fl-fluid-tab-pill",
  className = "",
}: {
  options: readonly FluidTabOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  layoutId?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();

  const onKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextIdx = (index + delta + options.length) % options.length;
    onChange(options[nextIdx].value);
    const tabs = e.currentTarget
      .closest('[role="tablist"]')
      ?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    tabs?.[nextIdx]?.focus();
  };

  return (
    <div
      className={"fl-fluid-tabs" + (className ? ` ${className}` : "")}
      role="tablist"
      aria-label={ariaLabel}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={"fl-fluid-tab" + (active ? " is-active" : "")}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => onKeyDown(e, idx)}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="fl-fluid-tab-thumb"
                transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="fl-fluid-tab-label">
              {opt.label}
              {opt.count !== undefined ? (
                <span className="fl-fluid-tab-count tabular">
                  {" "}
                  {opt.count}
                </span>
              ) : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ── 5. Collapsible List Stack (Watermelon UI) ────────────────────────────── */
export function ListStack<T>({
  items,
  getKey,
  renderItem,
  collapsedCount = 2,
  expandLabel,
  collapseLabel = "Collapse list",
  className = "",
}: {
  items: readonly T[];
  getKey: (item: T, index: number) => string;
  renderItem: (item: T, index: number) => ReactNode;
  collapsedCount?: number;
  expandLabel?: (hiddenCount: number) => string;
  collapseLabel?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);

  if (items.length <= collapsedCount) {
    return (
      <div className={"fl-list-stack is-expanded " + className}>
        {items.map((item, idx) => (
          <div key={getKey(item, idx)} className="fl-list-stack-item">
            {renderItem(item, idx)}
          </div>
        ))}
      </div>
    );
  }

  const hiddenCount = items.length - collapsedCount;
  const visibleItems = expanded ? items : items.slice(0, collapsedCount);

  return (
    <div
      className={
        "fl-list-stack" +
        (expanded ? " is-expanded" : " is-collapsed") +
        (className ? ` ${className}` : "")
      }
    >
      <div className="fl-list-stack-deck">
        <AnimatePresence initial={false}>
          {visibleItems.map((item, idx) => (
            <motion.div
              key={getKey(item, idx)}
              layout={!reduced}
              initial={reduced ? false : { opacity: 0, y: -6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={
                reduced
                  ? { opacity: 0 }
                  : { opacity: 0, y: -6, scale: 0.985 }
              }
              transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
              className="fl-list-stack-item"
            >
              {renderItem(item, idx)}
            </motion.div>
          ))}
        </AnimatePresence>
        {!expanded && (
          <div className="fl-list-stack-peek" aria-hidden="true">
            <span className="fl-list-peek-layer is-1" />
            {hiddenCount > 1 && <span className="fl-list-peek-layer is-2" />}
          </div>
        )}
      </div>
      <button
        type="button"
        className="fl-list-stack-toggle"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span>
          {expanded
            ? collapseLabel
            : expandLabel
              ? expandLabel(hiddenCount)
              : `Show ${hiddenCount} more`}
        </span>
        <motion.span
          animate={{ rotate: expanded ? 180 : 0 }}
          transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
          aria-hidden="true"
          className="inline-flex"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </motion.span>
      </button>
    </div>
  );
}

/* ── 6. Sticky Card Stack on Scroll (skiper16) ────────────────────────────── */
export type StickyCardItem = {
  id: string;
  step: string;
  title: string;
  copy: string;
  meta: string;
  accent?: string;
};

function StickyStackCard({
  item,
  index,
  total,
  progress,
}: {
  item: StickyCardItem;
  index: number;
  total: number;
  progress: MotionValue<number>;
}) {
  const reduced = useReducedMotion();
  const targetScale = 1 - Math.max(0, total - 1 - index) * 0.032;
  const start = index / total;
  const end = 1;
  const scale = useTransform(progress, [start, end], [1, targetScale]);

  return (
    <motion.article
      className="fl-sticky-card"
      style={{
        top: `calc(96px + ${index * 18}px)`,
        scale: reduced ? 1 : scale,
        ["--fl-card-accent" as string]: item.accent || "var(--accent)",
      }}
    >
      <div className="fl-sticky-card-head">
        <span className="fl-sticky-num font-mono">{item.step}</span>
        <small className="fl-sticky-meta font-mono">{item.meta}</small>
      </div>
      <h3>{item.title}</h3>
      <p>{item.copy}</p>
    </motion.article>
  );
}

export function StickyCardStack({
  items,
  className = "",
}: {
  items: readonly StickyCardItem[];
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end end"],
  });

  return (
    <div ref={ref} className={"fl-sticky-stack " + className}>
      {items.map((item, idx) => (
        <StickyStackCard
          key={item.id}
          item={item}
          index={idx}
          total={items.length}
          progress={scrollYProgress}
        />
      ))}
    </div>
  );
}

/* ── 7. SVG Follow Scroll Spine (skiper19) ────────────────────────────────── */
export function SvgScrollSpine({
  className = "",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 80%", "end 35%"],
  });
  const smooth = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });

  return (
    <div ref={ref} className={"fl-spine-wrap " + className}>
      <svg
        className="fl-spine-svg"
        viewBox="0 0 2 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line
          x1="1"
          y1="0"
          x2="1"
          y2="100"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeOpacity="0.16"
        />
        <motion.line
          x1="1"
          y1="0"
          x2="1"
          y2="100"
          stroke="var(--mkt-indigo, var(--accent))"
          strokeWidth="2"
          style={{ pathLength: reduced ? 1 : smooth }}
        />
      </svg>
      <div className="fl-spine-content">{children}</div>
    </div>
  );
}

/* ── 8. Word-by-Word Scroll Reveal Statement (skiper70 / skiper72) ─────────── */
function RevealWord({
  word,
  index,
  total,
  progress,
}: {
  word: string;
  index: number;
  total: number;
  progress: MotionValue<number>;
}) {
  const start = (index / total) * 0.72;
  const end = Math.min(1, start + 0.28);
  const opacity = useTransform(progress, [start, end], [0.24, 1]);
  return (
    <motion.span className="fl-reveal-word" style={{ opacity }}>
      {word}{" "}
    </motion.span>
  );
}

export function WordRevealText({
  text,
  className = "",
}: {
  text: string;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 88%", "end 48%"],
  });

  if (reduced) {
    return <p className={"fl-word-reveal " + className}>{text}</p>;
  }

  const words = text.split(/\s+/).filter(Boolean);
  return (
    <p ref={ref} className={"fl-word-reveal " + className}>
      {words.map((word, idx) => (
        <RevealWord
          key={`${word}-${idx}`}
          word={word}
          index={idx}
          total={words.length}
          progress={scrollYProgress}
        />
      ))}
    </p>
  );
}

/* ── 9. Active Tab Progress Bar Fill (skiper78 Dia-style carousel) ────────── */
export function ShowcaseTabProgress({
  activeKey,
  durationMs = 5200,
  paused = false,
}: {
  activeKey: string;
  durationMs?: number;
  paused?: boolean;
}) {
  const reduced = useReducedMotion();
  if (reduced) return null;
  return (
    <span className="fl-showcase-progress" aria-hidden="true">
      <motion.span
        key={activeKey}
        className="fl-showcase-progress-fill"
        initial={{ scaleX: 0 }}
        animate={paused ? undefined : { scaleX: 1 }}
        transition={{ duration: durationMs / 1000, ease: "linear" }}
      />
    </span>
  );
}

/* ── 10. Split Card Accordion (Watermelon UI card-split-accordian) ────────── */
export function SplitCardAccordion({
  open,
  onToggle,
  header,
  children,
  className = "",
  highlighted = false,
}: {
  open: boolean;
  onToggle: () => void;
  header: ReactNode;
  children: ReactNode;
  className?: string;
  highlighted?: boolean;
}) {
  const reduced = useReducedMotion();
  const panelId = useId();

  return (
    <motion.article
      layout={!reduced}
      transition={reduced ? { duration: 0 } : SPRING_CARD}
      className={
        "fl-split-card" +
        (open ? " is-open" : "") +
        (highlighted ? " is-highlighted" : "") +
        (className ? ` ${className}` : "")
      }
    >
      <div className="fl-split-card-head">
        <button
          type="button"
          className="fl-split-card-trigger"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={onToggle}
        >
          <span className="fl-split-card-title">{header}</span>
          <motion.span
            className="fl-split-card-chevron"
            animate={{ rotate: open ? 180 : 0 }}
            transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
            aria-hidden="true"
          >
            <ChevronDown className="w-4 h-4" />
          </motion.span>
        </button>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={panelId}
            className="fl-split-card-panel"
            initial={
              reduced ? { opacity: 1 } : { opacity: 0, height: 0 }
            }
            animate={
              reduced ? { opacity: 1 } : { opacity: 1, height: "auto" }
            }
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={
              reduced ? { duration: 0 } : { duration: 0.24, ease: EASE_CURRIO }
            }
          >
            <div className="fl-split-card-body">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

/* ── 11. Adaptive Slider (Watermelon UI adaptive-slider) ──────────────────── */
export function AdaptiveSlider({
  value,
  min,
  max,
  step = 5,
  onChange,
  label,
  formatValue = (v) => `${v}`,
  className = "",
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (next: number) => void;
  label: string;
  formatValue?: (val: number) => string;
  className?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const pct = Math.max(0, Math.min(100, ((value - min) / Math.max(1, max - min)) * 100));

  return (
    <div
      className={
        "fl-slider" +
        (dragging ? " is-dragging" : "") +
        (className ? ` ${className}` : "")
      }
    >
      <div className="fl-slider-head">
        <span className="fl-slider-label">{label}</span>
        <span className="fl-slider-value tabular">{formatValue(value)}</span>
      </div>
      <div className="fl-slider-track-wrap">
        <div className="fl-slider-track" aria-hidden="true">
          <div className="fl-slider-fill" style={{ width: `${pct}%` }} />
        </div>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          className="fl-slider-input"
          onPointerDown={() => setDragging(true)}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onBlur={() => setDragging(false)}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      </div>
      <div className="fl-slider-ticks tabular" aria-hidden="true">
        <span>{formatValue(min)}</span>
        <span>{formatValue(Math.round((min + max) / 2))}</span>
        <span>{formatValue(max)}</span>
      </div>
    </div>
  );
}

/* ── 12. Schedule / Action Confirm Button (Watermelon UI schedule-button) ─── */
export function ScheduleActionButton({
  onAction,
  idleLabel,
  doneLabel = "Done",
  icon,
  variant = "secondary",
  disabled = false,
  className = "",
}: {
  onAction: () => void | Promise<unknown>;
  idleLabel: string;
  doneLabel?: string;
  icon?: ReactNode;
  variant?: "primary" | "secondary" | "ghost";
  disabled?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [confirmed, setConfirmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    if (disabled) return;
    const out = await onAction();
    if (out === false) return;
    setConfirmed(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setConfirmed(false), 1800);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => void handleClick()}
      className={`btn ${variant} fl-schedule-btn` + (confirmed ? " is-done" : "") + (className ? ` ${className}` : "")}
    >
      <AnimatePresence mode="wait" initial={false}>
        {confirmed ? (
          <motion.span
            key="done"
            className="inline-flex items-center gap-1.5"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -5 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_CURRIO }}
          >
            <Check className="w-4 h-4" aria-hidden="true" />
            {doneLabel}
          </motion.span>
        ) : (
          <motion.span
            key="idle"
            className="inline-flex items-center gap-1.5"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -5 }}
            transition={{ duration: reduced ? 0 : 0.16, ease: EASE_CURRIO }}
          >
            {icon}
            {idleLabel}
          </motion.span>
        )}
      </AnimatePresence>
    </button>
  );
}

/* ── 13. Side Scroll Navigation (skiper60) ────────────────────────────────── */
export type SideNavItem = {
  id: string;
  label: string;
};

export function SideScrollNav({
  items,
  ariaLabel = "Section navigation",
  layoutId = "fl-side-nav-pill",
  className = "",
}: {
  items: readonly SideNavItem[];
  ariaLabel?: string;
  layoutId?: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined" || !items.length) return;
    const nodes = items
      .map((item) => document.getElementById(item.id))
      .filter((el): el is HTMLElement => Boolean(el));
    if (!nodes.length) return;

    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) {
          setActiveId(visible[0].target.id);
        }
      },
      { rootMargin: "-15% 0px -65% 0px", threshold: [0, 0.25, 0.6] },
    );
    nodes.forEach((node) => obs.observe(node));
    return () => obs.disconnect();
  }, [items]);

  const jumpTo = (id: string) => {
    setActiveId(id);
    const el = document.getElementById(id);
    el?.scrollIntoView({
      behavior: reduced ? "auto" : "smooth",
      block: "start",
    });
  };

  return (
    <nav
      className={"fl-side-nav" + (className ? ` ${className}` : "")}
      aria-label={ariaLabel}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            className={"fl-side-nav-item" + (active ? " is-active" : "")}
            aria-current={active ? "location" : undefined}
            onClick={() => jumpTo(item.id)}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                className="fl-side-nav-bar"
                transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                aria-hidden="true"
              />
            )}
            <span className="truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

/* ── 14. Dynamic Scroll Breadcrumb Bar (skiper57) ─────────────────────────── */
export function DynamicBreadcrumbBar({
  title,
  subtitle,
  right,
  triggerOffset = 140,
  className = "",
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  triggerOffset?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const onScroll = () => setShown(window.scrollY > triggerOffset);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [triggerOffset]);

  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          className={"fl-dyn-crumb" + (className ? ` ${className}` : "")}
          initial={reduced ? { opacity: 1 } : { opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -10 }}
          transition={{ duration: reduced ? 0 : 0.18, ease: EASE_CURRIO }}
          role="region"
          aria-label="Current context"
        >
          <div className="fl-dyn-crumb-text">
            <strong className="truncate">{title}</strong>
            {subtitle ? (
              <small className="truncate muted">{subtitle}</small>
            ) : null}
          </div>
          {right ? <div className="fl-dyn-crumb-right">{right}</div> : null}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ── 15. Continuous Pagination (Watermelon UI continuous-pagination) ──────── */
export function ContinuousPagination({
  page,
  hasNext,
  totalPages,
  onPageChange,
  className = "",
}: {
  page: number; // 0-indexed
  hasNext: boolean;
  totalPages?: number;
  onPageChange: (nextPage: number) => void;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const showPrev = page > 0;
  const showNext = totalPages !== undefined ? page + 1 < totalPages : hasNext;

  if (!showPrev && !showNext) return null;

  const pageNumbers =
    totalPages !== undefined && totalPages <= 7
      ? Array.from({ length: totalPages }, (_, i) => i)
      : null;

  return (
    <nav
      className={"fl-pagination" + (className ? ` ${className}` : "")}
      aria-label="Pagination"
    >
      <button
        type="button"
        className="fl-page-btn"
        disabled={!showPrev}
        onClick={() => onPageChange(page - 1)}
      >
        <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        <span>Previous</span>
      </button>

      <div className="fl-page-indicator tabular" aria-live="polite">
        {pageNumbers ? (
          pageNumbers.map((num) => {
            const active = num === page;
            return (
              <button
                key={num}
                type="button"
                className={"fl-page-num" + (active ? " is-active" : "")}
                aria-current={active ? "page" : undefined}
                onClick={() => onPageChange(num)}
              >
                {active && (
                  <motion.span
                    layoutId="fl-page-active-pill"
                    className="fl-page-num-bg"
                    transition={reduced ? { duration: 0 } : SPRING_SNAPPY}
                    aria-hidden="true"
                  />
                )}
                <span>{num + 1}</span>
              </button>
            );
          })
        ) : (
          <span className="fl-page-current">Page {page + 1}</span>
        )}
      </div>

      <button
        type="button"
        className="fl-page-btn"
        disabled={!showNext}
        onClick={() => onPageChange(page + 1)}
      >
        <span>Next</span>
        <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </nav>
  );
}
