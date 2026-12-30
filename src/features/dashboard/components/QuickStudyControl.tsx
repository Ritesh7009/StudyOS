import { Link } from "react-router-dom";
import { Timer } from "lucide-react";
import { formatDurationMinutes } from "../../../lib/format";

export function QuickStudyControl({
  courseId,
  lessonId,
}: {
  courseId?: string;
  lessonId?: string;
}) {
  const params = new URLSearchParams();
  if (courseId && lessonId) {
    params.set("course", courseId);
    params.set("lesson", lessonId);
  }
  const suffix = params.toString();

  return (
    <section className="db-quick-study" aria-label="Quick Study">
      <div className="db-quick-copy">
        <Timer className="w-4 h-4 db-quick-icon" aria-hidden="true" />
        <div>
          <strong>Focus session</strong>
          <span>Launch a timed block from your study plan</span>
        </div>
      </div>
      <div
        className="db-quick-segment"
        role="group"
        aria-label="Session duration"
      >
        {[15, 30, 60].map((m) => (
          <Link
            key={m}
            className="db-quick-option tabular"
            to={`/quick-study?minutes=${m}${suffix ? "&" + suffix : ""}`}
          >
            {formatDurationMinutes(m)}
          </Link>
        ))}
        <Link
          className="db-quick-option is-custom"
          to={`/quick-study${suffix ? "?" + suffix : ""}`}
        >
          Custom
        </Link>
      </div>
    </section>
  );
}
