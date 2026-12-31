import { version as APP_VERSION } from "../../../package.json";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { AlertCircle, CheckCircle2, Copy, Send } from "lucide-react";
import { toast } from "sonner";
import { api, useAuth } from "../../services/api";
import { Button } from "../../components/ui/button";
import { sanitizeRoutePath } from "../../lib/safeRedirect";

const FEEDBACK_CATEGORIES = [
  "Bug report",
  "Feature request",
  "Design or usability",
  "Performance",
  "Course import",
  "Planner and scheduling",
  "Learning experience",
  "General feedback",
  "Other",
] as const;

const FEEDBACK_PRIORITIES = [
  "Low",
  "Medium",
  "High",
  "Blocking my work",
] as const;

const FEEDBACK_FEATURE_AREAS = [
  "Dashboard",
  "Courses & library",
  "Course import",
  "Course builder",
  "Learning player",
  "Planner & routines",
  "Practice & mistakes",
  "Notes",
  "Flashcards & revision",
  "Analytics",
  "Quick Study",
  "Settings & account",
  "Interactive demo",
  "Landing page",
  "Other",
] as const;


function inferAreaFromPath(path: string): (typeof FEEDBACK_FEATURE_AREAS)[number] {
  if (path === "/" || path === "") return "Dashboard";
  if (path.startsWith("/courses/import")) return "Course import";
  if (path.includes("/build")) return "Course builder";
  if (path.includes("/learn")) return "Learning player";
  if (path.startsWith("/courses") || path.startsWith("/library")) return "Courses & library";
  if (path.startsWith("/planner")) return "Planner & routines";
  if (path.startsWith("/practice") || path.startsWith("/mistakes")) return "Practice & mistakes";
  if (path.startsWith("/notes")) return "Notes";
  if (path.startsWith("/revision")) return "Flashcards & revision";
  if (path.startsWith("/analytics")) return "Analytics";
  if (path.startsWith("/quick-study")) return "Quick Study";
  if (path.startsWith("/settings")) return "Settings & account";
  if (path.startsWith("/demo")) return "Interactive demo";
  if (path.startsWith("/welcome")) return "Landing page";
  return "Other";
}

function minimalDiagnostics(route: string) {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const width = typeof window !== "undefined" ? window.innerWidth : 1280;
  const deviceCategory = width < 680 ? "Mobile" : width < 1024 ? "Tablet" : "Desktop";

  let browserFamily = "Other";
  if (/Edg\//.test(ua)) browserFamily = "Edge";
  else if (/Firefox\//.test(ua)) browserFamily = "Firefox";
  else if (/Chrome\//.test(ua) && !/Edg\//.test(ua)) browserFamily = "Chrome";
  else if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) browserFamily = "Safari";

  let osFamily = "Other";
  if (/Windows/.test(ua)) osFamily = "Windows";
  else if (/Android/.test(ua)) osFamily = "Android";
  else if (/iPhone|iPad|iPod/.test(ua)) osFamily = "iOS";
  else if (/Mac OS X|Macintosh/.test(ua)) osFamily = "macOS";
  else if (/Linux/.test(ua)) osFamily = "Linux";

  return {
    deviceCategory,
    browserFamily,
    osFamily,
    appVersion: APP_VERSION,
    route: sanitizeRoutePath(route),
  };
}

function createSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function BetaFeedback() {
  const loc = useLocation();
  const user = useAuth((s) => s.user);
  const initialRoute = sanitizeRoutePath(loc.pathname === "/feedback" ? "/" : loc.pathname);

  const [category, setCategory] = useState<(typeof FEEDBACK_CATEGORIES)[number]>("Bug report");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<(typeof FEEDBACK_PRIORITIES)[number]>("Medium");
  const [expectedBehavior, setExpectedBehavior] = useState("");
  const [stepsToReproduce, setStepsToReproduce] = useState("");
  const [featureArea, setFeatureArea] = useState<(typeof FEEDBACK_FEATURE_AREAS)[number]>(() =>
    inferAreaFromPath(initialRoute),
  );
  const [route, setRoute] = useState(initialRoute);
  const [allowContact, setAllowContact] = useState(false);
  const [includeDiagnostics, setIncludeDiagnostics] = useState(false);

  const [serviceStatus, setServiceStatus] = useState<"checking" | "ready" | "unavailable">("checking");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successRef, setSuccessRef] = useState("");
  const [validationMsg, setValidationMsg] = useState("");

  const submissionRef = useRef<{ fingerprint: string; id: string; submittedAt: string } | null>(null);
  const submittingRef = useRef(false);

  useEffect(() => {
    let active = true;
    void api<{ enabled?: boolean }>("feedback/status", "GET")
      .then((res) => {
        if (!active) return;
        setServiceStatus(res?.enabled ? "ready" : "unavailable");
      })
      .catch(() => {
        if (!active) return;
        setServiceStatus("unavailable");
      });
    return () => {
      active = false;
    };
  }, []);

  const diagnosticsPreview = useMemo(() => minimalDiagnostics(route), [route]);
  const isBug = category === "Bug report";

  function clearForm() {
    setCategory("Bug report");
    setTitle("");
    setDescription("");
    setPriority("Medium");
    setExpectedBehavior("");
    setStepsToReproduce("");
    setFeatureArea(inferAreaFromPath(initialRoute));
    setRoute(initialRoute);
    setAllowContact(false);
    setIncludeDiagnostics(false);
    setErrorMsg("");
    setValidationMsg("");
    submissionRef.current = null;
  }

  function formatCopyText() {
    const lines = [
      `Category: ${category}`,
      `Priority: ${priority}`,
      `Feature: ${featureArea}`,
      `Route: ${sanitizeRoutePath(route)}`,
      `Title: ${title.trim()}`,
      "",
      "Description:",
      description.trim(),
    ];
    if (expectedBehavior.trim()) {
      lines.push("", "Expected behaviour:", expectedBehavior.trim());
    }
    if (stepsToReproduce.trim()) {
      lines.push("", "Steps to reproduce:", stepsToReproduce.trim());
    }
    if (includeDiagnostics) {
      lines.push(
        "",
        "Diagnostics:",
        `Device: ${diagnosticsPreview.deviceCategory}`,
        `Browser: ${diagnosticsPreview.browserFamily}`,
        `OS: ${diagnosticsPreview.osFamily}`,
        `Version: ${diagnosticsPreview.appVersion}`,
        `Route: ${diagnosticsPreview.route}`,
      );
    }
    return lines.join("\n");
  }

  async function handleCopyFallback() {
    try {
      await navigator.clipboard.writeText(formatCopyText());
      toast.success("Copied feedback to clipboard");
    } catch {
      toast.error("Clipboard unavailable. Select and copy your text manually.");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submittingRef.current || busy) return;
    setErrorMsg("");
    setValidationMsg("");
    setSuccessRef("");

    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    if (cleanTitle.length < 3 || cleanTitle.length > 120) {
      setValidationMsg("Please enter a short title between 3 and 120 characters.");
      return;
    }
    if (cleanDescription.length < 10 || cleanDescription.length > 4000) {
      setValidationMsg("Please share at least 10 characters describing your feedback (max 4,000).");
      return;
    }

    const safeRoute = sanitizeRoutePath(route);
    const basePayload = {
      category,
      title: cleanTitle,
      description: cleanDescription,
      priority,
      expectedBehavior: expectedBehavior.trim(),
      stepsToReproduce: stepsToReproduce.trim(),
      featureArea,
      route: safeRoute,
      allowContact,
      includeDiagnostics,
      ...(includeDiagnostics ? { diagnostics: diagnosticsPreview } : {}),
    };

    const fingerprint = JSON.stringify(basePayload);
    if (!submissionRef.current || submissionRef.current.fingerprint !== fingerprint) {
      submissionRef.current = {
        fingerprint,
        id: createSubmissionId(),
        submittedAt: new Date().toISOString(),
      };
    }

    const { id: submissionId, submittedAt } = submissionRef.current;
    const outboundPayload = {
      ...basePayload,
      ...(includeDiagnostics
        ? { diagnostics: { ...diagnosticsPreview, submittedAt } }
        : {}),
      submissionId,
      submittedAt,
    };

    submittingRef.current = true;
    setBusy(true);
    try {
      const res = await api<{ ok: boolean; ref?: string }>("feedback", "POST", outboundPayload);
      if (res?.ok === true) {
        setSuccessRef(res.ref && /^[A-Z0-9]{8}$/.test(res.ref) ? res.ref : "unavailable");
        clearForm();
        toast.success("Feedback sent");
      } else {
        setErrorMsg("We could not send your feedback right now. Your text is safe — please retry.");
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "We could not send your feedback right now. Your text is safe — please retry.";
      setErrorMsg(message);
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="db-root fb-page">
      <header className="db-header">
        <div className="db-header-copy">
          <div className="db-meta-line">
            <span className="db-salutation">Direct feedback</span>
          </div>
          <h1 className="db-greeting">Help improve Currio</h1>
          <p className="text-sm muted m-0 max-w-2xl">
            Found a bug, have an idea, or want to share your experience? Your feedback goes directly to the developer.
          </p>
        </div>
      </header>

      {successRef && (
        <section className="card row wrap items-start !gap-3 fb-status-card is-success" role="status" aria-live="polite">
          <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-[var(--accent)]" aria-hidden="true" />
          <div className="stack !gap-1 grow min-w-0">
            <strong className="text-sm">
              Thanks! Your feedback has been submitted successfully.
            </strong>
            <small className="muted tabular">
              Reference ID: {successRef}. This message is not saved to your Currio account.
            </small>
          </div>
        </section>
      )}

      {serviceStatus === "unavailable" && (
        <section className="card stack !gap-2 fb-status-card is-warning" role="status">
          <div className="row !gap-2 items-start">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="stack !gap-0.5">
              <strong className="text-sm">Direct email delivery is not configured right now</strong>
              <small className="muted">
                You can still draft your note below and copy it to share with the Currio developer.
              </small>
            </div>
          </div>
        </section>
      )}

      {user?.emailVerified === false && (
        <section className="card row !gap-2 items-start" role="alert">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span className="text-sm">
            Please verify your email address before sending direct feedback.
          </span>
        </section>
      )}

      <form className="card stack !gap-5 fb-form" onSubmit={handleSubmit} noValidate>
        <div className="pair">
          <label>
            Category
            <select
              name="category"
              value={category}
              onChange={(e) => setCategory(e.target.value as (typeof FEEDBACK_CATEGORIES)[number])}
            >
              {FEEDBACK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority <span className="muted text-xs">(optional)</span>
            <select
              name="priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as (typeof FEEDBACK_PRIORITIES)[number])}
            >
              {FEEDBACK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label>
          Short title
          <input
            name="title"
            type="text"
            required
            maxLength={120}
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSuccessRef("");
            }}
            placeholder="Brief summary of the issue or idea"
          />
          <small className="muted tabular">{title.length} / 120</small>
        </label>

        <label>
          Description
          <textarea
            name="description"
            rows={5}
            required
            maxLength={4000}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setSuccessRef("");
            }}
            placeholder="What happened, what felt confusing, or what would make Currio better?"
          />
          <small className="muted tabular">{description.length} / 4000</small>
        </label>

        {isBug && (
          <div className="stack !gap-4">
            <label>
              Expected behaviour <span className="muted text-xs">(optional)</span>
              <textarea
                name="expectedBehavior"
                rows={2}
                maxLength={1500}
                value={expectedBehavior}
                onChange={(e) => setExpectedBehavior(e.target.value)}
                placeholder="What did you expect to happen instead?"
              />
            </label>
            <label>
              Steps to reproduce <span className="muted text-xs">(optional)</span>
              <textarea
                name="stepsToReproduce"
                rows={3}
                maxLength={2000}
                value={stepsToReproduce}
                onChange={(e) => setStepsToReproduce(e.target.value)}
                placeholder="1. Opened…&#10;2. Clicked…"
              />
            </label>
          </div>
        )}

        <div className="pair">
          <label>
            Page or feature
            <select
              name="featureArea"
              value={featureArea}
              onChange={(e) => setFeatureArea(e.target.value as (typeof FEEDBACK_FEATURE_AREAS)[number])}
            >
              {FEEDBACK_FEATURE_AREAS.map((area) => (
                <option key={area} value={area}>
                  {area}
                </option>
              ))}
            </select>
          </label>
          <label>
            Affected route <span className="muted text-xs">(sanitized)</span>
            <input
              name="route"
              type="text"
              maxLength={120}
              value={route}
              onChange={(e) => setRoute(e.target.value)}
              onBlur={() => setRoute(sanitizeRoutePath(route))}
              placeholder="/"
            />
          </label>
        </div>

        <fieldset className="stack !gap-3 fb-consent">
          <legend className="text-xs font-medium uppercase tracking-wider muted">
            Privacy options
          </legend>

          <label className="row items-start !gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              name="allowContact"
              checked={allowContact}
              onChange={(e) => setAllowContact(e.target.checked)}
              className="mt-1"
            />
            <span className="stack !gap-0.5">
              <span>You can contact me about this feedback.</span>
              <small className="muted">
                {user?.email
                  ? `Shares your verified account email (${user.email}) as the reply-to address with the developer.`
                  : "Shares your verified account email as the reply-to address with the developer."}
                {" "}Leave unchecked to send without contact details.
              </small>
            </span>
          </label>

          <label className="row items-start !gap-2.5 text-sm cursor-pointer">
            <input
              type="checkbox"
              name="includeDiagnostics"
              checked={includeDiagnostics}
              onChange={(e) => setIncludeDiagnostics(e.target.checked)}
              className="mt-1"
            />
            <span className="stack !gap-0.5">
              <span>Include minimal diagnostic info</span>
              <small className="muted">
                Broad device category, browser family, OS family, app version, sanitized route, and timestamp only.
              </small>
            </span>
          </label>

          {includeDiagnostics && (
            <div className="fb-diag-preview text-xs font-mono tabular">
              <span>Device: {diagnosticsPreview.deviceCategory}</span>
              <span>Browser: {diagnosticsPreview.browserFamily}</span>
              <span>OS: {diagnosticsPreview.osFamily}</span>
              <span>Version: {diagnosticsPreview.appVersion}</span>
              <span>Route: {diagnosticsPreview.route}</span>
            </div>
          )}
        </fieldset>

        {validationMsg && (
          <p role="alert" className="text-sm danger-text m-0">
            {validationMsg}
          </p>
        )}

        {errorMsg && (
          <div className="card row wrap items-center justify-between !gap-3 fb-status-card is-error" role="alert">
            <span className="text-sm grow">{errorMsg}</span>
            <Button type="button" variant="secondary" onClick={() => void handleCopyFallback()}>
              <Copy />
              Copy feedback
            </Button>
          </div>
        )}

        <div className="row wrap justify-between items-center !gap-3 pt-2 border-t border-[var(--line)]">
          <small className="muted max-w-md">
            Sent straight to the developer by email. Feedback is not saved to your account history or browser storage.
          </small>
          <div className="row wrap !gap-2">
            {(title || description || expectedBehavior || stepsToReproduce) && (
              <Button type="button" variant="ghost" disabled={busy} onClick={clearForm}>
                Clear
              </Button>
            )}
            {serviceStatus === "unavailable" && (title.trim() || description.trim()) && (
              <Button type="button" variant="secondary" onClick={() => void handleCopyFallback()}>
                <Copy />
                Copy feedback
              </Button>
            )}
            <Button
              type="submit"
              disabled={busy || serviceStatus === "unavailable" || user?.emailVerified === false}
            >
              <Send />
              {busy ? "Sending feedback…" : "Send feedback"}
            </Button>
          </div>
        </div>
      </form>
    </div>
  );
}
