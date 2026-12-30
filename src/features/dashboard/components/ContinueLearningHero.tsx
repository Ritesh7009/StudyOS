import { Link } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowRight, Plus } from "lucide-react";
import type { Lesson, Module, Path, Summary } from "../../../types";
import type { Task } from "../../planner/Planner";
import { open } from "../../../stores/dialog";
import { Button } from "../../../components/ui/button";
import { mins } from "../../../components/ui/common";
import { EASE_CURRIO } from "../../../components/ui/Motion";
import { timeLabel } from "../../../lib/studySchedule";
import { Meter } from "../../courses/List";
import { LearningArtwork } from "./LearningArtwork";

export function ContinueLearningHero({
  current,
  lesson,
  module,
  block,
  blockStatus,
  chosen,
  incompleteActive,
  activeCount,
  path,
  onSelectFocus,
}: {
  current?: Summary;
  lesson?: Lesson;
  module?: Module;
  block?: Task;
  blockStatus?: "now" | "today" | "overdue";
  chosen?: Summary;
  incompleteActive: Summary[];
  activeCount: number;
  path?: Path;
  onSelectFocus: (courseId: string) => void;
}) {
  const prefersReduced = useReducedMotion();

  if (!current) {
    return (
      <section className="study-next db-hero is-empty" aria-label="Get started">
        <div className="db-hero-empty">
          <span className="db-eyebrow">Your study space</span>
          <h2 className="study-next-empty-title">
            {activeCount
              ? "Required lessons complete"
              : "What would you like to learn?"}
          </h2>
          <p className="study-next-empty-copy">
            {activeCount
              ? "Review your work, explore practice exercises, or start another course."
              : "Turn a playlist into a structured course or build your own curriculum."}
          </p>
          <div className="row wrap !gap-3 items-center">
            <Link className="home-hero-cta" to="/courses/import">
              <span className="home-cta-swatch" aria-hidden="true" />
              <span className="home-hero-cta-label">Import course</span>
              <ArrowRight className="home-hero-cta-arrow" aria-hidden="true" />
            </Link>
            <Button variant="secondary" onClick={() => open("course")}>
              <Plus />
              Create course
            </Button>
          </div>
          <Link className="study-next-template-link" to="/paths">
            {path?.title || "Explore learning path templates"}
            <ArrowRight aria-hidden="true" />
          </Link>
        </div>
      </section>
    );
  }

  const contextLabel = block
    ? [
        blockStatus === "now"
          ? "Scheduled now"
          : blockStatus === "today"
            ? "Scheduled today"
            : "Overdue",
        block.title,
        timeLabel(block),
      ]
        .filter(Boolean)
        .join(" · ")
    : chosen
      ? "Your focus"
      : current.accessed
        ? "Continue where you stopped"
        : "Start here";

  const resumeHref =
    "/courses/" +
    current.id +
    (lesson ? "/learn/" + lesson.id : "/build");
  const ctaText = lesson
    ? current.accessed
      ? "Resume lesson"
      : "Start learning"
    : "Edit curriculum";

  return (
    <section className="study-next db-hero" aria-label="Continue learning">
      <div className="db-hero-copy">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${current.id}:${lesson?.id || "empty"}`}
            className="db-hero-inner"
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE_CURRIO }}
          >
            <div className="study-next-meta">
              <Link
                className="study-next-course truncate"
                to={"/courses/" + current.id}
              >
                {current.title}
              </Link>
              {module && (
                <span className="study-next-module truncate">
                  {module.title}
                </span>
              )}
            </div>

            <small className="db-hero-status" aria-live="polite">
              {contextLabel}
            </small>

            <h2 className="study-next-title db-hero-title" title={lesson?.title}>
              {lesson?.title || "Add your first lesson"}
            </h2>

            <div className="study-next-progress">
              <Meter done={current.done} total={current.total} />
              <div className="study-next-stats">
                <span className="desk-mono-meta tabular">
                  {current.done} / {current.total} lessons
                </span>
                {current.remaining ? (
                  <span className="desk-mono-meta tabular">
                    {mins(current.remaining)} left
                  </span>
                ) : null}
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        <div className="study-next-actions row wrap !gap-2.5 items-center">
          <Link className="home-hero-cta" to={resumeHref}>
            <span className="home-cta-swatch" aria-hidden="true" />
            <span className="home-hero-cta-label">{ctaText}</span>
            <ArrowRight className="home-hero-cta-arrow" aria-hidden="true" />
          </Link>
          <Link
            className="db-hero-secondary-link"
            to={`/courses/${current.id}`}
          >
            View curriculum
          </Link>
          {incompleteActive.length > 0 && (
            <select
              aria-label="Change focus course"
              className="db-focus-select"
              value={chosen?.id || ""}
              onChange={(e) => onSelectFocus(e.target.value)}
            >
              <option value="">Automatic focus</option>
              {incompleteActive.map((c) => (
                <option key={c.id} value={c.id}>
                  Focus: {c.title}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      <div className="db-hero-media">
        <LearningArtwork
          course={current}
          lesson={lesson}
          moduleTitle={module?.title}
        />
      </div>
    </section>
  );
}
