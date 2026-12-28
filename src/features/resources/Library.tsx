import { useState, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Bookmark,
  ExternalLink,
  FileText,
  Library as LibraryIcon,
  NotebookPen,
  Search,
  Star,
} from "lucide-react";
import { useData } from "../../services/api";
import { Tabs, TabsList, TabsTrigger } from "../../components/ui/primitives";
import { SpotlightCard } from "../../components/ui/effects";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import { safeHref, type Note, type Resource, type Summary } from "../../types";
import Notes from "../notes/Notes";
import Resources, { Bookmarks } from "./Resources";

type LibraryTab = "all" | "notes" | "resources" | "bookmarks" | "documents";

type BookmarkItem = {
  id: string;
  title: string;
  course_id: string;
  lesson_id: string;
  created_at?: string;
};

export default function Library() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get("tab") || "all";
  const tab: LibraryTab =
    rawTab === "notes" ||
    rawTab === "resources" ||
    rawTab === "bookmarks" ||
    rawTab === "documents"
      ? rawTab
      : "all";
  const [query, setQuery] = useState("");
  const [courseFilter, setCourseFilter] = useState("all");
  const [favOnly, setFavOnly] = useState(false);

  const notes = useData<Note[]>("notes", tab === "all");
  const resources = useData<Resource[]>("resources", tab === "all" || tab === "documents");
  const bookmarks = useData<BookmarkItem[]>("bookmarks", tab === "all");
  const courses = useData<Summary[]>("courses", tab === "all" || tab === "documents");

  const setTab = (next: string) => {
    const p = new URLSearchParams(params);
    if (next === "all") p.delete("tab");
    else p.set("tab", next);
    setParams(p, { replace: true });
  };

  const q = query.trim().toLowerCase();

  const filteredNotes = useMemo(() => {
    const list = notes.data || [];
    return list.filter((n) => {
      if (courseFilter !== "all" && n.course_id !== courseFilter) return false;
      if (favOnly && !n.pinned) return false;
      if (!q) return true;
      return `${n.title} ${n.body} ${n.tags}`.toLowerCase().includes(q);
    });
  }, [notes.data, courseFilter, favOnly, q]);

  const filteredResources = useMemo(() => {
    const list = resources.data || [];
    return list.filter((r) => {
      if (tab === "documents") {
        const isDoc =
          /pdf|doc|article|book|paper|sheet|slides/i.test(r.kind) ||
          /\.pdf($|\?)/i.test(r.url);
        if (!isDoc) return false;
      }
      if (favOnly && !r.favorite) return false;
      if (!q) return true;
      return `${r.title} ${r.url} ${r.tags} ${r.collection} ${r.description}`
        .toLowerCase()
        .includes(q);
    });
  }, [resources.data, tab, favOnly, q]);

  const filteredBookmarks = useMemo(() => {
    const list = bookmarks.data || [];
    return list.filter((b) => {
      if (courseFilter !== "all" && b.course_id !== courseFilter) return false;
      if (!q) return true;
      return b.title.toLowerCase().includes(q);
    });
  }, [bookmarks.data, courseFilter, q]);

  const loadingAll =
    tab === "all" && (!notes.data || !resources.data || !bookmarks.data);

  return (
    <>
      <header className="row wrap !gap-3">
        <div className="grow stack !gap-0.5">
          <h1>Library</h1>
          <p className="text-sm muted">
            All your notes, saved resources, bookmarks, and document references
            in one searchable place.
          </p>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList variant="segmented" aria-label="Library sections">
          <TabsTrigger value="all">Overview</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
          <TabsTrigger value="bookmarks">Bookmarks</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "notes" && <Notes />}
      {tab === "resources" && <Resources />}
      {tab === "bookmarks" && <Bookmarks />}

      {(tab === "all" || tab === "documents") && (
        <div className="stack">
          <div className="row wrap !gap-2">
            <span className="input grow min-w-[220px]">
              <Search />
              <input
                type="search"
                aria-label="Search library"
                placeholder={
                  tab === "documents"
                    ? "Search PDFs, papers, docs, articles…"
                    : "Search notes, resources, bookmarks…"
                }
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </span>
            {tab === "all" && courses.data && courses.data.length > 0 && (
              <select
                aria-label="Filter by course"
                value={courseFilter}
                onChange={(e) => setCourseFilter(e.target.value)}
                className="min-w-[160px]"
              >
                <option value="all">All courses</option>
                {courses.data.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              className={"btn " + (favOnly ? "secondary" : "ghost")}
              aria-pressed={favOnly}
              onClick={() => setFavOnly((v) => !v)}
            >
              <Star className="w-4 h-4" />
              {tab === "all" ? "Pinned & favorites" : "Favorites"}
            </button>
          </div>

          {tab === "all" && loadingAll ? (
            <ListPageSkeleton kind="resources" error={notes.error || resources.error || bookmarks.error} />
          ) : tab === "all" ? (
            <div className="grid gap-4 md:grid-cols-3">
              <SpotlightCard as="section" className="card stack">
                <div className="row">
                  <NotebookPen className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="grow text-base">Notes</h2>
                  <button
                    type="button"
                    className="link text-xs"
                    onClick={() => setTab("notes")}
                  >
                    Open ({filteredNotes.length})
                  </button>
                </div>
                {filteredNotes.length === 0 ? (
                  <p className="text-xs muted">
                    {q ? "No matching notes." : "No notes yet. Capture ideas inside any lesson."}
                  </p>
                ) : (
                  <div>
                    {filteredNotes.slice(0, 6).map((n) => (
                      <Link
                        key={n.id}
                        to={"/notes?note=" + n.id}
                        className="line row text-sm"
                      >
                        <span className="grow truncate">{n.title}</span>
                        {n.pinned && <small className="muted">Pinned</small>}
                      </Link>
                    ))}
                  </div>
                )}
              </SpotlightCard>

              <SpotlightCard as="section" className="card stack">
                <div className="row">
                  <LibraryIcon className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="grow text-base">Resources</h2>
                  <button
                    type="button"
                    className="link text-xs"
                    onClick={() => setTab("resources")}
                  >
                    Open ({filteredResources.length})
                  </button>
                </div>
                {filteredResources.length === 0 ? (
                  <p className="text-xs muted">
                    {q ? "No matching resources." : "Save articles, docs, and videos here."}
                  </p>
                ) : (
                  <div>
                    {filteredResources.slice(0, 6).map((r) => {
                      const href = safeHref(r.url);
                      return href ? (
                        <a
                          key={r.id}
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="line row text-sm"
                        >
                          <span className="grow truncate">{r.title}</span>
                          <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-60" />
                        </a>
                      ) : (
                        <div key={r.id} className="line row text-sm">
                          <span className="grow truncate">{r.title}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SpotlightCard>

              <SpotlightCard as="section" className="card stack">
                <div className="row">
                  <Bookmark className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="grow text-base">Bookmarks</h2>
                  <button
                    type="button"
                    className="link text-xs"
                    onClick={() => setTab("bookmarks")}
                  >
                    Open ({filteredBookmarks.length})
                  </button>
                </div>
                {filteredBookmarks.length === 0 ? (
                  <p className="text-xs muted">
                    {q ? "No matching bookmarks." : "Bookmark lessons you want to jump back to."}
                  </p>
                ) : (
                  <div>
                    {filteredBookmarks.slice(0, 6).map((b) => (
                      <Link
                        key={b.id}
                        to={`/courses/${b.course_id}/learn/${b.lesson_id}`}
                        className="line row text-sm"
                      >
                        <span className="grow truncate">{b.title}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </SpotlightCard>
            </div>
          ) : (
            <section className="card stack">
              <div className="row wrap">
                <FileText className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="grow text-base">Document references</h2>
                <button
                  type="button"
                  className="link text-xs"
                  onClick={() => setTab("resources")}
                >
                  Add reference in Resources
                </button>
              </div>
              <p className="text-xs muted">
                Shows saved PDF links, papers, slides, docs, and articles. Native
                PDF upload and annotation are deferred for a future release.
              </p>
              {!resources.data ? (
                <ListPageSkeleton kind="resources" error={resources.error} />
              ) : filteredResources.length === 0 ? (
                <p className="text-sm muted">
                  No document references yet. Save a PDF, article, or doc URL in
                  Resources to collect it here.
                </p>
              ) : (
                <div>
                  {filteredResources.map((r) => {
                    const href = safeHref(r.url);
                    return (
                      <div key={r.id} className="line row wrap text-sm !gap-2">
                        <div className="grow min-w-0">
                          <div className="font-medium truncate">{r.title}</div>
                          <small className="muted">
                            {[r.kind, r.collection, r.tags]
                              .filter(Boolean)
                              .join(" · ")}
                          </small>
                        </div>
                        {href && (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn ghost text-xs"
                          >
                            Open <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </>
  );
}
