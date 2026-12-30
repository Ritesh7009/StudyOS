import { useEffect, useRef, useState } from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from "motion/react";
import {
  CalendarDays,
  Code2,
  Layers,
  NotebookPen,
  PlayCircle,
  Check,
} from "lucide-react";

type StackLayer = {
  id: string;
  step: string;
  title: string;
  summary: string;
  accent: string;
  icon: typeof PlayCircle;
  detail: string;
  meta: string;
};

const STACK_LAYERS: StackLayer[] = [
  {
    id: "video",
    step: "01",
    title: "Video lecture",
    summary: "Watch lessons from playlists or direct links without sidebar distractions.",
    accent: "#315fad",
    icon: PlayCircle,
    detail: "Module 1 · Functions & Type Hints",
    meta: "18:40",
  },
  {
    id: "notes",
    step: "02",
    title: "Timestamped notes",
    summary: "Capture Markdown notes pinned to the exact second an idea clicked.",
    accent: "#227a72",
    icon: NotebookPen,
    detail: "04:12 — Type hints guide editors and catch bugs before runtime.",
    meta: "Markdown",
  },
  {
    id: "practice",
    step: "03",
    title: "Practice exercise",
    summary: "Apply concepts immediately with prompts, saved drafts, and mistake logs.",
    accent: "#c4583b",
    icon: Code2,
    detail: "Write a typed generator yielding running averages.",
    meta: "Draft saved",
  },
  {
    id: "cards",
    step: "04",
    title: "Flashcards & revision",
    summary: "Turn tricky notes into spaced-repetition cards reviewed on schedule.",
    accent: "#b5456c",
    icon: Layers,
    detail: "Q: When does a generator evaluate its next value?",
    meta: "Due today",
  },
  {
    id: "plan",
    step: "05",
    title: "Daily study plan",
    summary: "Place every lesson and review inside realistic daily time limits.",
    accent: "#554fd1",
    icon: CalendarDays,
    detail: "Today · 45 min planned · On track for Thursday",
    meta: "Scheduled",
  },
];

export default function LearningStack3D() {
  const sectionRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [activeId, setActiveId] = useState<string>(STACK_LAYERS[0].id);
  const [canTilt, setCanTilt] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 821px)");
    setCanTilt(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setCanTilt(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "end start"],
  });

  // Gentle scroll-linked separation that fans out through the middle and gently settles back
  const separation = useTransform(scrollYProgress, [0.1, 0.45, 0.72, 0.96], [0, 1, 1, 0.25]);
  const smoothSep = useSpring(separation, { stiffness: 120, damping: 24, mass: 0.6 });

  const rawPointerX = useMotionValue(0);
  const rawPointerY = useMotionValue(0);
  const tiltY = useSpring(useTransform(rawPointerX, [-0.5, 0.5], [-3.2, 3.2]), {
    stiffness: 180,
    damping: 26,
  });
  const tiltX = useSpring(useTransform(rawPointerY, [-0.5, 0.5], [2.8, -2.8]), {
    stiffness: 180,
    damping: 26,
  });

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || !canTilt) return;
    const rect = e.currentTarget.getBoundingClientRect();
    rawPointerX.set((e.clientX - rect.left) / rect.width - 0.5);
    rawPointerY.set((e.clientY - rect.top) / rect.height - 0.5);
  };

  const handlePointerLeave = () => {
    rawPointerX.set(0);
    rawPointerY.set(0);
  };

  const activeLayer = STACK_LAYERS.find((l) => l.id === activeId) ?? STACK_LAYERS[0];

  return (
    <div ref={sectionRef} className="lp-stack3d-grid">
      {/* Left: Interactive 3D Layer Stage */}
      <div
        className="lp-stack3d-viewport"
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <motion.div
          className="lp-stack3d-plane"
          style={
            reduced || !canTilt
              ? undefined
              : {
                  rotateX: tiltX,
                  rotateY: tiltY,
                  transformStyle: "preserve-3d",
                }
          }
        >
          {STACK_LAYERS.map((layer, idx) => {
            const Icon = layer.icon;
            const isActive = layer.id === activeId;
            const offsetIndex = idx - 2; // -2..+2
            return (
              <StackCard
                key={layer.id}
                layer={layer}
                Icon={Icon}
                index={idx}
                offsetIndex={offsetIndex}
                isActive={isActive}
                reduced={Boolean(reduced)}
                canTilt={canTilt}
                smoothSep={smoothSep}
                onSelect={() => setActiveId(layer.id)}
              />
            );
          })}
        </motion.div>
      </div>

      {/* Right: Interactive Layer Step List */}
      <div className="lp-stack3d-steps" role="tablist" aria-label="Learning system layers">
        {STACK_LAYERS.map((layer) => {
          const Icon = layer.icon;
          const isActive = layer.id === activeId;
          return (
            <button
              key={layer.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`lp-stack3d-step${isActive ? " is-active" : ""}`}
              onClick={() => setActiveId(layer.id)}
              onMouseEnter={() => setActiveId(layer.id)}
            >
              <span
                className="lp-stack3d-step-icon"
                style={{
                  color: layer.accent,
                  background: `color-mix(in srgb, ${layer.accent} 12%, transparent)`,
                }}
                aria-hidden="true"
              >
                <Icon size={16} />
              </span>
              <span className="min-w-0 grow text-left">
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[11px] text-[#62666d]">{layer.step}</span>
                  <strong className="text-[14px] font-medium text-[#191a1c]">
                    {layer.title}
                  </strong>
                </span>
                <span className="block text-[13px] leading-snug text-[#545860] mt-0.5">
                  {layer.summary}
                </span>
              </span>
              {isActive && (
                <Check
                  size={15}
                  className="shrink-0"
                  style={{ color: activeLayer.accent }}
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StackCard({
  layer,
  Icon,
  index,
  offsetIndex,
  isActive,
  reduced,
  canTilt,
  smoothSep,
  onSelect,
}: {
  layer: StackLayer;
  Icon: typeof PlayCircle;
  index: number;
  offsetIndex: number;
  isActive: boolean;
  reduced: boolean;
  canTilt: boolean;
  smoothSep: ReturnType<typeof useSpring>;
  onSelect: () => void;
}) {
  // Desktop scroll separation moves cards vertically and subtly along Z
  const y = useTransform(smoothSep, (v) => offsetIndex * (14 + v * 28));
  const z = useTransform(smoothSep, (v) => (isActive ? 28 : 0) + (2 - Math.abs(offsetIndex)) * (4 * v));
  const scale = useTransform(smoothSep, (v) => (isActive ? 1.02 : 0.96 + v * 0.02));

  return (
    <motion.button
      type="button"
      className={`lp-stack3d-card${isActive ? " is-active" : ""}`}
      aria-pressed={isActive}
      onClick={onSelect}
      style={
        reduced || !canTilt
          ? { borderLeftColor: layer.accent, zIndex: isActive ? 20 : 1 }
          : {
              y,
              z,
              scale,
              zIndex: isActive ? 20 : 10 - index,
              borderLeftColor: layer.accent,
            }
      }
      transition={{ duration: reduced ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
    >
      <div className="lp-stack3d-card-head">
        <span className="flex items-center gap-2 min-w-0">
          <Icon size={15} style={{ color: layer.accent }} aria-hidden="true" />
          <span className="font-medium text-[13px] text-[#191a1c] truncate">
            {layer.title}
          </span>
        </span>
        <span className="font-mono text-[11px] text-[#62666d] shrink-0">
          {layer.meta}
        </span>
      </div>
      <div className="lp-stack3d-card-body">{layer.detail}</div>
      {isActive && <span className="sample-layer">
        {index === 0 && <><PlayCircle size={21}/><progress max={612} value={252}/>04:12 / 10:12</>}
        {index === 1 && <><b>Functions</b><mark>Annotate the return type with →</mark></>}
        {index === 2 && <><code>yield total / count</code><small>First attempt</small></>}
        {index === 3 && <><strong>Answer</strong>When next() is called.</>}
        {index === 4 && <>{["M","T","W","T","F","S","S"].map((day,i)=><b key={i} className={i===3 ? "sample-day" : ""}>{day}</b>)}</>}
      </span>}
    </motion.button>
  );
}
