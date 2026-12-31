import { useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { ArrowRight, Check, RotateCcw, CopyX } from "lucide-react";

type TransformItem = {
  id: string;
  label: string;
  meta: string;
  moduleTitle: string;
  lessonTitle: string;
  duplicate?: boolean;
};

const SCATTERED_ITEMS: TransformItem[] = [
  {
    id: "s1",
    label: "YouTube Watch Later · Part 7 of 19",
    meta: "42:10",
    moduleTitle: "Module 1 · Foundations",
    lessonTitle: "Functions & modular design",
  },
  {
    id: "s2",
    label: "notes-final-v2.md (browser tab #14)",
    meta: "Notes",
    moduleTitle: "Module 1 · Foundations",
    lessonTitle: "Timestamped summary · 04:12",
  },
  {
    id: "s3",
    label: "Duplicate intro clip — youtu.be/...",
    meta: "18:04",
    moduleTitle: "Filtered out",
    lessonTitle: "Duplicate detected automatically",
    duplicate: true,
  },
  {
    id: "s4",
    label: "API validation article bookmark",
    meta: "12 min",
    moduleTitle: "Module 2 · Practical build",
    lessonTitle: "Schema validation reading",
  },
];

export default function PlaylistTransformation() {
  const reduced = useReducedMotion();
  const [removedIds, setRemovedIds] = useState<string[]>(["s3"]);
  const [runKey, setRunKey] = useState(0);

  const toggleRemoved = (id: string) =>
    setRemovedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );

  const replay = () => {
    setRemovedIds(["s3"]);
    setRunKey((k) => k + 1);
  };

  const keptItems = SCATTERED_ITEMS.filter((i) => !removedIds.includes(i.id));
  const totalSkipped = SCATTERED_ITEMS.length - keptItems.length;

  return (
    <div className="lp-transform-wrap">
      <div className="lp-transform-grid">
        <div className="lp-transform-col is-before">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-[14px]">Before · Scattered resources</strong>
            <small className="font-mono">{SCATTERED_ITEMS.length} items</small>
          </div>
          {SCATTERED_ITEMS.map((item, idx) => {
            const removed = removedIds.includes(item.id);
            return (
              <motion.button
                key={`${item.id}-${runKey}`}
                type="button"
                className={`lp-tab-chip${removed ? " is-removed" : ""}`}
                aria-pressed={!removed}
                onClick={() => toggleRemoved(item.id)}
                initial={reduced ? false : { opacity: 0.3, x: -10, rotate: idx % 2 === 0 ? -0.6 : 0.6 }}
                animate={{ opacity: 1, x: 0, rotate: 0 }}
                transition={{
                  duration: reduced ? 0 : 0.38,
                  delay: reduced ? 0 : idx * 0.06,
                  ease: [0.16, 1, 0.3, 1],
                }}
              >
                <span className="min-w-0 break-words">{item.label}</span>
                <small className="font-mono shrink-0 flex items-center gap-1">
                  {removed ? (
                    <>
                      <CopyX size={12} aria-hidden="true" />
                      Skipped
                    </>
                  ) : (
                    item.meta
                  )}
                </small>
              </motion.button>
            );
          })}
          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
            <small>Select any item to include or skip it.</small>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[color:var(--mkt-indigo)] hover:underline underline-offset-4"
              onClick={replay}
            >
              <RotateCcw size={12} aria-hidden="true" />
              Replay transformation
            </button>
          </div>
        </div>

        <div className="lp-transform-arrow" aria-hidden="true">
          <ArrowRight size={20} />
        </div>

        <div className="lp-transform-col">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-[14px]">Course preview · {new Set(keptItems.map(i=>i.moduleTitle)).size} modules</strong>
            <small className="font-mono">
              {keptItems.length} kept{totalSkipped > 0 ? ` · ${totalSkipped} skipped` : ""}
            </small>
          </div>
          {keptItems.length === 0 ? (
            <p className="text-sm m-0">Select at least one resource to build your module.</p>
          ) : (
            <AnimatePresence mode="popLayout">
              {keptItems.map((item, idx) => (
                <motion.div
                  layout={!reduced}
                  className="lp-order-row"
                  key={`${item.id}-${runKey}`}
                  initial={reduced ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reduced ? undefined : { opacity: 0, scale: 0.96 }}
                  transition={{
                    duration: reduced ? 0 : 0.34,
                    delay: reduced ? 0 : idx * 0.055,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  <span className="lp-order-idx">0{idx + 1}</span>
                  <div className="min-w-0 grow">
                    <div className="break-words font-medium text-[color:var(--mkt-fg)]">{item.lessonTitle}</div>
                    <small>{item.moduleTitle} · {item.meta}</small>
                  </div>
                  <Check size={14} className="text-[color:var(--mkt-indigo)] shrink-0" aria-hidden="true" />
                </motion.div>
              ))}
            </AnimatePresence>
          )}
          <small className="pt-1">Interactive demo preview · No data leaves your browser.</small>
        </div>
      </div>
    </div>
  );
}
