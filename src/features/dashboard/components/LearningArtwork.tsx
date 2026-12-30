import { useEffect, useRef, useState, type PointerEvent } from "react";
import { motion, useReducedMotion } from "motion/react";
import { BookOpen, Play } from "lucide-react";
import type { Lesson, Summary } from "../../../types";
import { getSubjectAccent } from "../../../lib/subjectColors";
import { EASE_CURRIO } from "../../../components/ui/Motion";

function isValidLessonThumb(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "i.ytimg.com" ||
        parsed.hostname === "img.youtube.com" ||
        parsed.hostname === "i9.ytimg.com")
    );
  } catch {
    return false;
  }
}

function isSafeHttpsUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function LearningArtwork({
  course,
  lesson,
  moduleTitle,
}: {
  course: Summary;
  lesson?: Lesson;
  moduleTitle?: string;
}) {
  const prefersReduced = useReducedMotion();
  const stackRef = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [lessonImgFailed, setLessonImgFailed] = useState(false);
  const [coverImgFailed, setCoverImgFailed] = useState(false);

  const artworkKey = `${course.id}:${lesson?.id || "none"}:${lesson?.thumbnail || ""}:${course.playlistThumbnail || ""}`;

  useEffect(() => {
    setLessonImgFailed(false);
    setCoverImgFailed(false);
  }, [artworkKey]);

  const accent = getSubjectAccent(course.title, course.category);

  // Strict 3-tier artwork priority:
  // 1. Valid lesson-specific thumbnail (verified naturalWidth > 120 onLoad)
  // 2. Course playlist cover (only if explicitly enabled, labeled as course artwork)
  // 3. Deterministic subject-specific typographic fallback
  const lessonThumb =
    !lessonImgFailed && isValidLessonThumb(lesson?.thumbnail)
      ? lesson!.thumbnail
      : null;

  const courseCoverCandidate =
    course.usePlaylistCover && isSafeHttpsUrl(course.playlistThumbnail)
      ? course.playlistThumbnail
      : isSafeHttpsUrl(course.cover) && !course.cover.includes("default")
        ? course.cover
        : null;
  const courseCover = !lessonThumb && !coverImgFailed ? courseCoverCandidate : null;

  const canTilt =
    !prefersReduced &&
    typeof window !== "undefined" &&
    window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

  const handleMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!canTilt || !stackRef.current) return;
    const rect = stackRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    // Clamp strictly to max ~2.5 deg for calm editorial feel
    setTilt({
      x: Math.max(-2.5, Math.min(2.5, -ny * 5)),
      y: Math.max(-2.5, Math.min(2.5, nx * 5)),
    });
  };

  const resetTilt = () => setTilt({ x: 0, y: 0 });

  return (
    <div
      ref={stackRef}
      className="db-art-stack"
      onPointerMove={handleMove}
      onPointerLeave={resetTilt}
      aria-hidden="true"
    >
      <div
        className="db-art-layer db-art-layer-back"
        style={{ borderColor: accent.tintVar }}
      />
      <div
        className="db-art-layer db-art-layer-mid"
        style={{
          background: accent.gradient,
        }}
      />
      <motion.div
        key={artworkKey}
        className="db-art-frame"
        initial={prefersReduced ? false : { opacity: 0.72, scale: 0.985 }}
        animate={{
          opacity: 1,
          scale: 1,
          rotateX: tilt.x,
          rotateY: tilt.y,
        }}
        transition={{ duration: 0.34, ease: EASE_CURRIO }}
      >
        {lessonThumb ? (
          <>
            <img
              src={lessonThumb}
              alt=""
              className="db-art-img"
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth <= 120) {
                  setLessonImgFailed(true);
                }
              }}
              onError={() => setLessonImgFailed(true)}
            />
            <span className="db-art-play">
              <Play className="w-3.5 h-3.5 fill-current" />
            </span>
          </>
        ) : courseCover ? (
          <>
            <img
              src={courseCover}
              alt=""
              className="db-art-img"
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={(e) => {
                if (e.currentTarget.naturalWidth <= 120) {
                  setCoverImgFailed(true);
                }
              }}
              onError={() => setCoverImgFailed(true)}
            />
            <span className="db-art-caption">Course artwork</span>
          </>
        ) : (
          <div
            className="db-art-fallback"
            style={{
              background: accent.gradient,
              borderColor: accent.tintVar,
            }}
          >
            <div className="db-art-fallback-top">
              <span
                className="db-art-fallback-subject"
                style={{ color: accent.cssVar }}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {accent.label}
              </span>
              {course.total > 0 && (
                <span className="db-art-fallback-count tabular">
                  {Math.round((100 * course.done) / course.total)}%
                </span>
              )}
            </div>
            <div className="db-art-fallback-body">
              <p className="db-art-fallback-course">{course.title}</p>
              {moduleTitle && (
                <span className="db-art-fallback-module">{moduleTitle}</span>
              )}
            </div>
            <div
              className="db-art-fallback-accent-bar"
              style={{ background: accent.cssVar }}
            />
          </div>
        )}
      </motion.div>
    </div>
  );
}
