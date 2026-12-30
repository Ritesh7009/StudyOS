import { useConnectivity, Offline } from "./app/Offline";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { reloadWorkspace } from "./lib/reloadWorkspace";
import { buildAuthRedirect, readSafeNext } from "./lib/safeRedirect";
import { qc, refresh, useAuth } from "./services/api";
import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react";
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

function BootMessage() {
  return (
    <div className="stack items-center !gap-3">
      <Logo />
      <small>Loading your workspace…</small>
    </div>
  );
}

function BootScreen() {
  return (
    <div className="app-boot" role="status" aria-label="Loading Currio">
      <BootMessage />
    </div>
  );
}

function StartupCurtain() {
  const isPresent = useIsPresent();
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className="app-boot app-boot-curtain"
      role="status"
      aria-label="Loading Currio"
      aria-hidden={!isPresent}
      initial={false}
      exit={reduceMotion ? undefined : {
        clipPath: "ellipse(120% 0% at 50% -15%)",
        transition: { duration: 0.2, ease: [0.4, 0, 0.2, 1] },
      }}
    >
      <BootMessage />
    </motion.div>
  );
}

function StartupOutlet({ onReady }: { onReady: (ready: true) => void }) {
  useLayoutEffect(() => {
    onReady(true);
  }, [onReady]);
  return <Outlet />;
}

function Startup() {
  const online = useConnectivity();
  const [started, setStarted] = useState(false);
  const [showCurtain, setShowCurtain] = useState(false);

  useEffect(() => {
    if (!online || started) return;
    const delay = window.setTimeout(() => setShowCurtain(true), 150);
    return () => window.clearTimeout(delay);
  }, [online, started]);

  if (!online) return <Offline />;

  return (
    <>
      <Suspense fallback={started ? <BootScreen /> : null}>
        <App onReady={setStarted} />
      </Suspense>
      <AnimatePresence>
        {!started && showCurtain && <StartupCurtain />}
      </AnimatePresence>
    </>
  );
}

function ProtectedRedirect() {
  const loc = useLocation();
  return <Navigate to={buildAuthRedirect(loc.pathname, loc.search, loc.hash)} replace />;
}

function App({ onReady }: { onReady: (ready: true) => void }) {
  const { user, ready } = useAuth();
  if (!ready) return null;
  if (!user) {
    return (
      <Routes>
        <Route element={<StartupOutlet onReady={onReady} />}>
          <Route path="/" element={<Landing />} />
          <Route path="/welcome" element={<Landing />} />
          <Route path="/demo" element={<DemoWorkspace />} />
          <Route path="/login" element={<Auth initialMode="signin" />} />
          <Route path="/signin" element={<Auth initialMode="signin" />} />
          <Route path="/signup" element={<Auth initialMode="signup" />} />
          <Route path="/register" element={<Auth initialMode="signup" />} />
        </Route>
        <Route path="*" element={<ProtectedRedirect />} />
      </Routes>
    );
  }
  const dest = readSafeNext();
  return (
    <Routes>
      <Route element={<StartupOutlet onReady={onReady} />}>
        <Route path="/welcome" element={<Landing />} />
        <Route path="/demo" element={<DemoWorkspace />} />
        <Route path="/*" element={<Workspace />} />
      </Route>
      <Route path="/login" element={<Navigate to={dest} replace />} />
      <Route path="/signin" element={<Navigate to={dest} replace />} />
      <Route path="/signup" element={<Navigate to={dest} replace />} />
      <Route path="/register" element={<Navigate to={dest} replace />} />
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
          <Startup />
          <ResponsiveToaster />
        </BrowserRouter>
      </QueryClientProvider>
    </MotionConfig>
  </ErrorBoundary>,
);
