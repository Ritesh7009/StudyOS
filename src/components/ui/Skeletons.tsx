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
    <div className="stack" role="status" aria-label="Loading dashboard">
      <div className="skel skel-hero" />
      <div className="home">
        <div className="stack">
          <div className="skel-strip">
            <div className="skel skel-kpi" />
            <div className="skel skel-kpi" />
            <div className="skel skel-kpi" />
            <div className="skel skel-kpi" />
          </div>
          <div className="skel-card-grid">
            <div className="skel skel-card" />
            <div className="skel skel-card" />
          </div>
        </div>
        <div className="stack">
          <div className="skel skel-panel" />
          <div className="skel skel-panel-sm" />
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

export function ListPageSkeleton({ error }: { error?: Error | null }) {
  if (error) return <ErrorCard error={error} />;
  return (
    <div className="stack" role="status" aria-label="Loading content">
      <div className="row wrap">
        <div className="skel skel-title grow" />
        <div className="skel skel-btn" />
      </div>
      <div className="skel skel-tabs" />
      <div className="skel skel-row" />
      <div className="skel skel-row" />
      <div className="skel skel-row" />
      <div className="skel skel-row" />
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
