import { Link } from "react-router-dom";
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Code2,
  FileText,
  Layers,
  RotateCcw,
} from "lucide-react";
import type {
  AnalyticsData,
  MistakeItem,
  Note,
  Path,
  PracticeItem,
} from "../../../types";

function plainExcerpt(raw?: string | null): string {
  if (!raw) return "";
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*_`~[\]()!]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
}

export function ContinueWork({
  stats,
  notes,
  practice,
  practiceReason,
  unresolvedMistakes,
  path,
  hasActiveCourse,
}: {
  stats: AnalyticsData;
  notes?: Note[];
  practice?: PracticeItem;
  practiceReason?: string;
  unresolvedMistakes?: MistakeItem[];
  path?: Path;
  hasActiveCourse: boolean;
}) {
  const noteMap = new Map((notes || []).map((n) => [n.id, n]));
  const recentNotes = stats.recent_notes.slice(0, 3);
  const recentBookmarks = stats.recent_bookmarks.slice(0, 3);
  const hasAny =
    !hasActiveCourse ||
    Boolean(practice) ||
    Boolean(unresolvedMistakes?.length) ||
    stats.due_cards > 0 ||
    Boolean(stats.next_review) ||
    Boolean(path) ||
    recentNotes.length > 0 ||
    recentBookmarks.length > 0;

  if (!hasAny) return null;

  return (
    <section className="db-section db-continue-work" aria-label="Continue your work">
      <div className="desk-section-head">
        <h2>Continue your work</h2>
      </div>

      <div className="db-work-grid">
        <Link
          className="db-work-row"
          to={stats.due_cards > 0 ? "/revision?mode=due" : "/revision"}
        >
          <Layers className="db-work-icon" aria-hidden="true" />
          <div className="db-work-copy">
            <strong>Flashcards &amp; revision</strong>
            <span>
              {stats.due_cards > 0
                ? `${stats.due_cards} due for review`
                : stats.next_review
                  ? `Next review ${stats.next_review}`
                  : "Create your first deck"}
            </span>
          </div>
          <ArrowRight className="db-work-arrow" aria-hidden="true" />
        </Link>

        {practice ? (
          <Link className="db-work-row" to={`/practice?item=${practice.id}`}>
            <Code2 className="db-work-icon" aria-hidden="true" />
            <div className="db-work-copy">
              <strong>
                {practiceReason ? `Next practice · ${practiceReason}` : "Next practice"}
              </strong>
              <span className="truncate">{practice.title}</span>
            </div>
            <ArrowRight className="db-work-arrow" aria-hidden="true" />
          </Link>
        ) : (
          !hasActiveCourse && (
            <Link className="db-work-row" to="/practice">
              <Code2 className="db-work-icon" aria-hidden="true" />
              <div className="db-work-copy">
                <strong>Practice problems</strong>
                <span>Build recall with guided prompts</span>
              </div>
              <ArrowRight className="db-work-arrow" aria-hidden="true" />
            </Link>
          )
        )}

        {!!unresolvedMistakes?.length && (
          <Link
            className="db-work-row"
            to={`/mistakes?item=${unresolvedMistakes[0].id}`}
          >
            <RotateCcw className="db-work-icon" aria-hidden="true" />
            <div className="db-work-copy">
              <strong>
                {unresolvedMistakes.length} mistake{unresolvedMistakes.length === 1 ? "" : "s"} to revisit
              </strong>
              <span className="truncate">{unresolvedMistakes[0].title}</span>
            </div>
            <ArrowRight className="db-work-arrow" aria-hidden="true" />
          </Link>
        )}

        {path && (
          <Link className="db-work-row" to="/paths">
            <BookOpen className="db-work-icon" aria-hidden="true" />
            <div className="db-work-copy">
              <strong>Learning path</strong>
              <span className="truncate">{path.title}</span>
            </div>
            <ArrowRight className="db-work-arrow" aria-hidden="true" />
          </Link>
        )}
      </div>

      {recentNotes.length > 0 && (
        <div className="db-notes-strip">
          <div className="db-subhead">
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Recent notes</span>
            <Link to="/notes">All notes</Link>
          </div>
          <div className="db-paper-grid">
            {recentNotes.map((n) => {
              const fullNote = noteMap.get(n.id);
              const excerpt = plainExcerpt(fullNote?.body);
              return (
                <Link
                  key={n.id}
                  to={`/notes?note=${n.id}`}
                  className="db-paper-card"
                >
                  <strong className="truncate">{n.title}</strong>
                  {excerpt && <p>{excerpt}</p>}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {recentBookmarks.length > 0 && (
        <div className="db-bookmarks-strip">
          <div className="db-subhead">
            <Bookmark className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Bookmarks</span>
            <Link to="/bookmarks">View all</Link>
          </div>
          <div className="db-bookmark-list">
            {recentBookmarks.map((b) => (
              <Link
                key={b.id}
                to={`/courses/${b.course_id}/learn/${b.lesson_id}`}
                className="db-bookmark-item truncate"
              >
                {b.title}
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
