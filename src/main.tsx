import { useConnectivity, Offline } from "./app/Offline";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { reloadWorkspace } from "./lib/reloadWorkspace";
import { buildAuthRedirect, readSafeNext } from "./lib/safeRedirect";
import { qc, refresh, useAuth } from "./services/api";
import { lazy, Suspense, useEffect, useState } from "react";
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

const bootLight =
  localStorage.theme === "light" ||
  (localStorage.theme === "system" &&
    window.matchMedia("(prefers-color-scheme: light)").matches);
if (bootLight) document.documentElement.classList.add("light");
document
  .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
  .forEach((m) => m.setAttribute("content", bootLight ? "#FAFAFA" : "#0D0D10"));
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

function ProtectedRedirect() {
  const loc = useLocation();
  return <Navigate to={buildAuthRedirect(loc.pathname, loc.search, loc.hash)} replace />;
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
        <Route path="*" element={<ProtectedRedirect />} />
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

function ResponsiveToaster() {
  const [mobile, setMobile] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(max-width: 820px)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 820px)");
    const onChange = (e: MediaQueryListEvent) => setMobile(e.matches);
    setMobile(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return (
    <Toaster
      richColors
      closeButton
      position={mobile ? "top-center" : "bottom-right"}
      offset={mobile ? 64 : 20}
      mobileOffset={{ top: 64, left: 12, right: 12 }}
    />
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
          <ResponsiveToaster />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  </ErrorBoundary>,
);
