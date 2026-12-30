import { RefreshCw } from "lucide-react";
import { Button } from "./button";

function ErrorCard({ error }: { error: Error }) {
  return (
    <div className="card stack" role="alert">
      {error.message}
      <Button onClick={() => location.reload()}>
        <RefreshCw />
        Retry
      </Button>
    </div>
  );
}

export function DashboardSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="db-root" role="status" aria-label="Loading dashboard">
      <div className="db-header">
        <div className="db-header-copy stack !gap-2">
          <div className="skel skel-line w-48" />
          <div className="skel skel-title w-72 !h-9" />
        </div>
        <div className="skel !w-52 !h-14 !rounded-[12px]" />
      </div>
      <div className="skel !w-full !h-[212px] !rounded-[16px]" />
      <div className="skel !w-full !h-[62px] !rounded-[14px]" />
      <div className="db-main-grid">
        <div className="stack !gap-2.5">
          <div className="skel skel-line w-28" />
          {[1, 2, 3].map((n) => (
            <div className="skel skel-row !h-[60px] !rounded-[12px]" key={n} />
          ))}
        </div>
        <div className="stack !gap-2.5">
          <div className="skel skel-line w-28" />
          <div className="skel skel-panel !h-[212px] !rounded-[14px]" />
        </div>
      </div>
      <div className="stack !gap-2.5">
        <div className="skel skel-line w-36" />
        <div className="db-courses-grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="skel !h-[126px] !rounded-[14px]" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function CoursesSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading courses">
      <div className="row wrap">
        <div className="skel skel-title grow" />
        <div className="skel skel-btn" />
        <div className="skel skel-btn" />
      </div>
      <div className="row wrap">
        <div className="skel skel-input grow" />
        <div className="skel skel-select" />
        <div className="skel skel-select" />
      </div>
      <div className="skel-card-grid">
        <div className="skel skel-card" />
        <div className="skel skel-card" />
        <div className="skel skel-card" />
      </div>
    </div>
  );
}

export function BuilderSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading course builder">
      <div className="row wrap">
        <div className="skel skel-title grow" />
        <div className="skel skel-btn" />
        <div className="skel skel-btn" />
      </div>
      <div className="skel skel-bar" />
      <div className="skel skel-module" />
      <div className="skel skel-module" />
      <div className="skel skel-module" />
    </div>
  );
}

export function LearnSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="room" role="status" aria-label="Loading lesson">
      <div className="topbar">
        <div className="skel skel-title grow" />
        <div className="skel skel-btn" />
      </div>
      <div className="room-grid">
        <div className="skel-sidebar hidden md:block" />
        <div className="lesson stack">
          <div className="skel skel-video" />
          <div className="skel skel-title" />
          <div className="skel skel-line" />
          <div className="skel skel-line w-2/3" />
        </div>
      </div>
    </div>
  );
}

export function AnalyticsSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading analytics">
      <div className="skel skel-title" />
      <div className="skel-strip">
        <div className="skel skel-kpi" />
        <div className="skel skel-kpi" />
        <div className="skel skel-kpi" />
        <div className="skel skel-kpi" />
      </div>
      <div className="columns">
        <div className="stack">
          <div className="skel skel-chart" />
          <div className="skel skel-panel-sm" />
        </div>
        <div className="stack">
          <div className="skel skel-panel" />
          <div className="skel skel-panel-sm" />
        </div>
      </div>
    </div>
  );
}

export function NotesSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading notes">
      <div className="row wrap">
        <div className="skel skel-title grow" />
        <div className="skel skel-btn" />
      </div>
      <div className="split">
        <div className="stack">
          <div className="skel skel-row" />
          <div className="skel skel-row" />
          <div className="skel skel-row" />
          <div className="skel skel-row" />
        </div>
        <div className="skel skel-editor" />
      </div>
    </div>
  );
}

type ListKind =
  | "planner"
  | "revision"
  | "practice"
  | "resources"
  | "bookmarks"
  | "paths"
  | "settings"
  | "help";
export function ListPageSkeleton({
  error,
  kind,
  section = false,
}: {
  error?: Error | null;
  kind?: ListKind;
  section?: boolean;
}) {
  if (error) return <ErrorCard error={error} />;
  const rows = kind === "settings" ? 3 : kind === "paths" ? 2 : 4;
  return (
    <div
      className="stack"
      role="status"
      aria-label={"Loading " + (kind || "content")}
    >
      {!section && (
        <div className="row wrap">
          <div className="skel skel-title grow" />
          {kind !== "settings" && kind !== "help" && (
            <div className="skel skel-btn" />
          )}
        </div>
      )}
      {!section &&
        ["planner", "revision", "practice", "resources"].includes(
          kind || "",
        ) && <div className="skel skel-tabs" />}
      {kind === "planner" && !section && (
        <div className="skel-strip">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skel skel-kpi" />
          ))}
        </div>
      )}
      {kind === "revision" ? (
        <div className="flashcard-stage stack">
          <div className="skel skel-line" />
          <div className="skel skel-panel" />
          <div className="skel skel-bar" />
        </div>
      ) : (
        Array.from({ length: rows }, (_, i) => (
          <div key={i} className="row">
            {kind !== "help" && (
              <div
                className="skel"
                style={{
                  width: kind === "resources" ? 48 : 20,
                  height: kind === "resources" ? 48 : 20,
                }}
              />
            )}
            <div className="stack grow">
              <div
                className="skel skel-line"
                style={{ width: i % 2 ? "52%" : "66%" }}
              />
              {kind !== "planner" && (
                <div className="skel skel-line" style={{ width: "38%" }} />
              )}
              {(kind === "paths" || kind === "help" || kind === "practice") && (
                <div className="skel skel-bar" />
              )}
            </div>
            {kind === "settings" && <div className="skel skel-btn" />}
          </div>
        ))
      )}
    </div>
  );
}

export function ImportStudioSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading import studio">
      <div className="skel skel-title" />
      <div className="skel skel-bar" />
      <div className="skel-card-grid">
        <div className="skel skel-card" />
        <div className="skel skel-card" />
        <div className="skel skel-card" />
      </div>
    </div>
  );
}
