import { useConnectivity, Offline } from "./app/Offline";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { reloadWorkspace } from "./lib/reloadWorkspace";
import { qc, refresh, useAuth } from "./services/api";
import { lazy, Suspense } from "react";
import { MotionConfig } from "motion/react";
import { Logo } from "./components/ui/common";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import "./styles/main.css";
import "./styles/work.css";
import "./styles/study.css";
import "./styles/dashboard.css";
import "./styles/workspace.css";

const Landing = lazy(() => import("./features/marketing/Landing"));
const DemoWorkspace = lazy(() => import("./features/marketing/DemoWorkspace"));
const Auth = lazy(() => import("./features/auth/Auth"));
const Workspace = lazy(() => import("./app/Workspace"));

// Handle lazy dependency failures in data requests as well as route components.
// Keep the error rejection intact and let the learner choose when to reload.
window.addEventListener("vite:preloadError", () => {
  toast.error("A Currio file could not load.", {
    id: "currio-module-recovery",
    description: "Reload to request the latest version. Save any open work first if possible.",
    duration: Infinity,
    action: { label: "Reload", onClick: () => void reloadWorkspace() },
  });
});

if (
  localStorage.theme === "light" ||
  (localStorage.theme === "system" &&
    window.matchMedia("(prefers-color-scheme: light)").matches)
)
  document.documentElement.classList.add("light");
if (navigator.onLine) void refresh();
else window.addEventListener("online", () => location.reload(), { once: true });

function BootScreen() {
  return (
    <div className="app-boot" role="status" aria-label="Loading Currio">
      <div className="stack items-center !gap-3">
        <Logo />
        <small>Loading your workspace…</small>
      </div>
    </div>
  );
}

function readSafeNext(): string {
  try {
    const raw = new URLSearchParams(window.location.search).get("next") || "";
    if (raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/login") && !raw.startsWith("/signup")) {
      return raw;
    }
  } catch {
    // ignore malformed URL
  }
  return "/";
}

function App() {
  const online = useConnectivity();
  const { user, ready } = useAuth();
  if (!online) return <Offline />;
  if (!ready) return <BootScreen />;
  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/welcome" element={<Landing />} />
        <Route path="/demo" element={<DemoWorkspace />} />
        <Route path="/login" element={<Auth initialMode="signin" />} />
        <Route path="/signin" element={<Auth initialMode="signin" />} />
        <Route path="/signup" element={<Auth initialMode="signup" />} />
        <Route path="/register" element={<Auth initialMode="signup" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }
  const dest = readSafeNext();
  return (
    <Routes>
      <Route path="/welcome" element={<Landing />} />
      <Route path="/demo" element={<DemoWorkspace />} />
      <Route path="/login" element={<Navigate to={dest} replace />} />
      <Route path="/signin" element={<Navigate to={dest} replace />} />
      <Route path="/signup" element={<Navigate to={dest} replace />} />
      <Route path="/register" element={<Navigate to={dest} replace />} />
      <Route path="/*" element={<Workspace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={qc}>
        <BrowserRouter>
          <Suspense fallback={<BootScreen />}>
            <App />
          </Suspense>
          <Toaster richColors />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  </ErrorBoundary>,
);
