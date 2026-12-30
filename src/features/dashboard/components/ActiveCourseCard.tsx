import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen } from "lucide-react";
import type { Summary } from "../../../types";
import { getSubjectAccent } from "../../../lib/subjectColors";
import { mins } from "../../../components/ui/common";
import ActionMenu from "../../../components/ui/ActionMenu";
import { Meter } from "../../courses/List";

function isSafeHttpsUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function ActiveCourseCard({ course }: { course: Summary }) {
  const navigate = useNavigate();
  const accent = getSubjectAccent(course.title, course.category);
  const completed = course.total > 0 && course.done >= course.total;
  const empty = course.count === 0;
  const targetUrl = empty
    ? `/courses/${course.id}/build`
    : `/courses/${course.id}/learn/current`;
  const ctaLabel = empty ? "Add lessons" : completed ? "Review" : course.accessed ? "Continue" : "Start";

  const coverUrl =
    course.usePlaylistCover && isSafeHttpsUrl(course.playlistThumbnail)
      ? course.playlistThumbnail
      : isSafeHttpsUrl(course.cover) && !course.cover.includes("default")
        ? course.cover
        : null;

  return (
    <article className="db-course-card">
      <Link
        to={targetUrl}
        className="db-course-card-media"
        tabIndex={-1}
        aria-hidden="true"
      >
        {coverUrl ? (
          <img
            src={coverUrl}
            alt=""
            className="db-course-card-img"
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div
            className="db-course-card-fallback"
            style={{ background: accent.gradient }}
          >
            <BookOpen
              className="w-4 h-4"
              style={{ color: accent.cssVar }}
              aria-hidden="true"
            />
            <span
              className="db-course-card-subject"
              style={{ color: accent.cssVar }}
            >
              {accent.label}
            </span>
          </div>
        )}
      </Link>

      <div className="db-course-card-body">
        <div className="db-course-card-head">
          <Link to={`/courses/${course.id}`} className="db-course-card-title">
            {course.title}
          </Link>
          <ActionMenu
            label={`Actions for ${course.title}`}
            items={[
              {
                label: empty ? "Edit curriculum" : "Open player",
                onSelect: () => navigate(targetUrl),
              },
              {
                label: "Course details",
                onSelect: () => navigate(`/courses/${course.id}`),
              },
              {
                label: "Build curriculum",
                onSelect: () => navigate(`/courses/${course.id}/build`),
              },
            ]}
          />
        </div>

        <div className="db-course-card-progress">
          <Meter done={course.done} total={course.total} />
          <div className="db-course-card-stats tabular">
            <span>
              {empty
                ? "No lessons yet"
                : `${course.done} / ${course.total} lessons`}
            </span>
            {!empty && course.remaining > 0 && (
              <span>{mins(course.remaining)} left</span>
            )}
            {completed && <span>Complete</span>}
          </div>
        </div>

        <Link to={targetUrl} className="db-course-card-action">
          <span>{ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
