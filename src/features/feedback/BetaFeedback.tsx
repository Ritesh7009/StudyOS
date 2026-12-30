import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { useData, save, remove, download } from "../../services/api";
import { Button } from "../../components/ui/button";
import { classifyAppError } from "../../lib/format";
import { Modal, values } from "../../components/ui/common";
import { SpotlightCard } from "../../components/ui/effects";
import { ListPageSkeleton } from "../../components/ui/Skeletons";
import {
  FEEDBACK_CATEGORIES,
  formatFeedbackMarkdown,
} from "../../lib/mistakeHelpers";
import { redactReport, shareFeedback } from "../../lib/shareFeedback";
import { sanitizeRoutePath } from "../../lib/safeRedirect";
import type {
  BetaFeedbackItem,
  FeedbackCategory,
  FeedbackPriority,
} from "../../types";

function FeedbackModal({
  initial,
  defaultRoute,
  close,
}: {
  initial?: BetaFeedbackItem;
  defaultRoute: string;
  close: () => void;
}) {
  const [busy, setBusy] = useState(false);

  return (
    <Modal
      title={initial ? "Edit beta feedback" : "Record beta feedback"}
      close={close}
    >
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = values(e.currentTarget);
          const title = String(d.title || "").trim();
          if (!title) return;
          setBusy(true);
          const ok = await save(
            initial ? "feedback/" + initial.id : "feedback",
            {
              title,
              description: String(d.description || ""),
              category: (d.category as FeedbackCategory) || "General suggestion",
              priority: (d.priority as FeedbackPriority) || "medium",
              route: sanitizeRoutePath(String(d.route || defaultRoute)),
              repro_steps: String(d.repro_steps || ""),
            },
            initial ? "PATCH" : "POST",
          );
          setBusy(false);
          if (ok) {
            toast.success(initial ? "Feedback updated" : "Feedback saved privately");
            close();
          }
        }}
      >
        <p className="text-xs muted">
          Private to your account only. Query strings, URL hashes, notes, and
          tokens are never attached.
        </p>
        <label>
          Title
          <input
            name="title"
            required
            autoFocus
            maxLength={200}
            defaultValue={initial?.title}
            placeholder="Short summary of the issue or idea"
          />
        </label>
        <div className="pair">
          <label>
            Category
            <select
              name="category"
              defaultValue={initial?.category || "Bug"}
            >
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              name="priority"
              defaultValue={initial?.priority || "medium"}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>
        </div>
        <label>
          Application route (sanitized)
          <input
            name="route"
            maxLength={160}
            defaultValue={sanitizeRoutePath(initial?.route || defaultRoute)}
          />
        </label>
        <label>
          Description
          <textarea
            name="description"
            rows={3}
            maxLength={5000}
            defaultValue={initial?.description}
            placeholder="What happened, or what felt confusing?"
          />
        </label>
        <label>
          Steps to reproduce (optional)
          <textarea
            name="repro_steps"
            rows={2}
            maxLength={3000}
            defaultValue={initial?.repro_steps}
            placeholder="1. Opened… 2. Clicked…"
          />
        </label>
        <div className="row justify-end !gap-2">
          <Button type="button" variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button disabled={busy}>
            {busy ? "Saving…" : initial ? "Save changes" : "Save feedback"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default function BetaFeedback() {
  const loc = useLocation();
  const { data, error, refetch, isFetching } = useData<BetaFeedbackItem[]>("feedback");
  const [report, review] = useState<string | null>(null);
  const [catFilter, setCatFilter] = useState("all");
  const [prioFilter, setPrioFilter] = useState("all");
  const [editing, setEditing] = useState<BetaFeedbackItem | "new" | null>(null);
  const [rowBusy, setRowBusy] = useState<Record<string, boolean>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});

  const filtered = useMemo(() => {
    const list = data || [];
    return list.filter((item) => {
      if (catFilter !== "all" && item.category !== catFilter) return false;
      if (prioFilter !== "all" && item.priority !== prioFilter) return false;
      return true;
    });
  }, [data, catFilter, prioFilter]);

  async function toggleResolved(item: BetaFeedbackItem) {
    if (rowBusy[item.id]) return;
    const nextResolved = !item.resolved;
    setRowBusy((prev) => ({ ...prev, [item.id]: true }));
    setRowError((prev) => {
      if (!prev[item.id]) return prev;
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
    try {
      const ok = await save("feedback/" + item.id, { resolved: nextResolved }, "PATCH");
      if (!ok) {
        setRowError((prev) => ({
          ...prev,
          [item.id]: `Could not ${nextResolved ? "resolve" : "reopen"} this entry. Please retry.`,
        }));
        return;
      }
      toast.success(nextResolved ? "Feedback resolved" : "Feedback reopened");
    } finally {
      setRowBusy((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }
  }

  if (error) {
    const info = classifyAppError(
      error,
      "We couldn't load your feedback. Please try again.",
    );
    return (
      <section className="card stack" role="alert">
        <div className="row !gap-2">
          <AlertCircle className="w-4 h-4 text-[var(--amber)] shrink-0" />
          <strong>{info.message}</strong>
        </div>
        <p className="text-sm muted">{info.recovery}</p>
        <div className="row wrap !gap-2">
          <Button
            variant="secondary"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RotateCcw />
            {isFetching ? "Retrying…" : "Retry"}
          </Button>
        </div>
        {info.code && (
          <details className="text-xs muted">
            <summary className="cursor-pointer">Technical details</summary>
            <p className="mt-1 font-mono">Reference code: {info.code}</p>
          </details>
        )}
      </section>
    );
  }

  if (!data) return <ListPageSkeleton kind="settings" />;
  const safe = data.map(shareFeedback);
  const support = import.meta.env.VITE_SUPPORT_EMAIL?.trim();
  const canEmail = /^[a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[A-Za-z]{2,}$/.test(support || "");

  return (
    <div className="stack">
      {report !== null && <Modal title="Review feedback" close={()=>review(null)}>
        <div className="stack">
          <label>Report for the developer
            <textarea rows={12} value={report} onChange={e=>review(e.target.value)} />
          </label>
          <small>Remove personal details before sharing. You control when to send.</small>
          <Button disabled={!report.trim()} onClick={async()=>{
            try {
              await navigator.clipboard.writeText(redactReport(report));
              toast.success("Copied to clipboard");
            } catch { toast.error("Clipboard unavailable. Select the text to copy it."); }
          }}>Copy reviewed report</Button>
          {canEmail && report.trim() ? (
            <div className="stack !gap-1.5">
              <a
                className="btn secondary"
                href={
                  "mailto:" +
                  support +
                  "?subject=Currio%20feedback&body=" +
                  encodeURIComponent(redactReport(report))
                }
              >
                Open email draft
              </a>
              <small className="muted">
                Your email application will open. Review and send the report.
              </small>
            </div>
          ) : (
            <small className="muted">
              No support email is configured in this build. Use Copy reviewed
              report above, or download the sanitized Markdown or JSON export
              from this page.
            </small>
          )}
        </div>
      </Modal>}
      <header className="row wrap !gap-3">
        <div className="grow stack !gap-0.5">
          <h1>Beta feedback</h1>
          <p className="text-sm muted">
            Saved privately to your account only. Direct developer submission is not enabled in
            this build — copy or export a sanitized Markdown/JSON report whenever you want to
            share feedback.
          </p>
        </div>
        {data.length > 0 && (
          <>
            <Button
              variant="secondary"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(formatFeedbackMarkdown(safe));
                  toast.success("Copied sanitized Markdown report to clipboard");
                } catch {
                  toast.error("Could not copy report. Use Download Markdown instead.");
                }
              }}
            >
              <Copy />
              Copy report
            </Button>
            <Button
              variant="secondary"
              onClick={() => download("currio-beta-feedback.json", safe)}
            >
              <Download />
              JSON
            </Button>
            <Button
              variant="secondary"
              onClick={() =>
                download("currio-beta-feedback.md", formatFeedbackMarkdown(safe))
              }
            >
              <Download />
              Markdown
            </Button>
          </>
        )}
        <Button onClick={() => setEditing("new")}>
          <MessageSquarePlus />
          Record issue
        </Button>
      </header>

      <div className="row wrap !gap-2">
        <select
          aria-label="Filter feedback category"
          value={catFilter}
          onChange={(e) => setCatFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          {FEEDBACK_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter feedback priority"
          value={prioFilter}
          onChange={(e) => setPrioFilter(e.target.value)}
        >
          <option value="all">All priorities</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <div className="card stack">
          <p className="text-sm muted">
            {data.length === 0
              ? "No feedback logged yet. Capture bugs, friction, or ideas while using Currio daily."
              : "No entries match your filters."}
          </p>
        </div>
      ) : (
        <div className="stack">
          {filtered.map((item) => (
            <SpotlightCard as="article" className="card stack" key={item.id}>
              <div className="row wrap !gap-2 items-start">
                <div className="grow min-w-0 stack !gap-0.5">
                  <h2 className="text-base">{item.title}</h2>
                  <small className="muted">
                    {item.category} · Priority: {item.priority} · Route:{" "}
                    <code>{item.route}</code> ·{" "}
                    {item.resolved ? "Resolved" : "Open"}
                  </small>
                </div>
                <div className="row wrap !gap-1.5">
                  <Button variant="secondary" onClick={()=>review(formatFeedbackMarkdown([shareFeedback(item)]) + "\nExpected behaviour\n")}>Review &amp; share</Button>
                  <Button
                    variant="secondary"
                    disabled={Boolean(rowBusy[item.id])}
                    onClick={() => void toggleResolved(item)}
                  >
                    {item.resolved ? <RotateCcw /> : <CheckCircle2 />}
                    {rowBusy[item.id]
                      ? "Saving…"
                      : item.resolved
                        ? "Reopen"
                        : "Resolve"}
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={Boolean(rowBusy[item.id])}
                    aria-label={`Edit ${item.title}`}
                    onClick={() => setEditing(item)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    disabled={Boolean(rowBusy[item.id])}
                    aria-label={`Delete ${item.title}`}
                    onClick={() =>
                      remove("feedback/" + item.id, item.title, {
                        title: "Delete feedback entry?",
                        description: "Removes this entry from your private beta log.",
                        confirmLabel: "Delete",
                      })
                    }
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              {rowError[item.id] && (
                <small role="alert" className="text-[var(--danger)]">
                  {rowError[item.id]}
                </small>
              )}
              {item.description && <p className="text-sm">{item.description}</p>}
              {item.repro_steps && (
                <pre className="text-xs font-mono whitespace-pre-wrap muted m-0">
                  {item.repro_steps}
                </pre>
              )}
            </SpotlightCard>
          ))}
        </div>
      )}

      {editing && (
        <FeedbackModal
          initial={editing === "new" ? undefined : editing}
          defaultRoute={sanitizeRoutePath(loc.pathname)}
          close={() => setEditing(null)}
        />
      )}
    </div>
  );
}
