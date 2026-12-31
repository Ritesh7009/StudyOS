import { observeTheme } from "./lib/theme";
import { mountCrowdCanvas } from "./lib/crowdCanvas";
import { useConnectivity, Offline } from "./app/Offline";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useLocation } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster, toast } from "sonner";
import { reloadWorkspace } from "./lib/reloadWorkspace";
import { buildAuthRedirect, readSafeNext } from "./lib/safeRedirect";
import { qc, refresh, useAuth } from "./services/api";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { MotionConfig, useReducedMotion } from "motion/react";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { TooltipProvider } from "./components/ui/tooltip";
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

const stopObservingTheme = observeTheme();
if (import.meta.hot) import.meta.hot.dispose(stopObservingTheme);
if (navigator.onLine) void refresh();
else window.addEventListener("online", () => location.reload(), { once: true });

const initialCurtain = document.querySelector<HTMLElement>(".app-boot-curtain");
const initialCrowdCanvas = initialCurtain?.querySelector<HTMLCanvasElement>(".startup-crowd-canvas");
let initialCrowdDispose = initialCrowdCanvas
  ? mountCrowdCanvas(initialCrowdCanvas, initialCurtain)
  : null;

function BootScreen() {
  return (
    <div className="app-boot" role="status">
      <small>Loading your workspace…</small>
    </div>
  );
}

type StartupProps = { onReady: (userId: string | null) => void };

function StartupOutlet({ onReady }: StartupProps) {
  const userId = useAuth((state) => state.user?.id ?? null);
  useLayoutEffect(() => {
    onReady(userId);
  }, [onReady, userId]);
  return <Outlet />;
}

function Startup() {
  const online = useConnectivity();
  const { user, ready } = useAuth();
  const userId = user?.id ?? null;
  const [renderedFor, setRenderedFor] = useState<string | null>();
  const activeCurtain = useRef(initialCurtain);
  const crowdDispose = useRef<(() => void) | null>(initialCrowdDispose);
  const previousUser = useRef<string | null>(null);
  const reduceMotion = useReducedMotion();
  const { pathname } = useLocation();
  const path = pathname.toLowerCase().replace(/\/+$/, "") || "/";
  const landing = path === "/welcome" || (path === "/" && !userId);
  useEffect(() => {
    if (ready && !userId && sessionStorage.getItem("currio:erased")) {
      sessionStorage.removeItem("currio:erased");
      toast.success("Your workspace and account have been deleted.");
    }
  }, [ready, userId]);

  useLayoutEffect(
    () => () => {
      crowdDispose.current?.();
      crowdDispose.current = null;
      initialCrowdDispose = null;
      activeCurtain.current?.remove();
    },
    [],
  );

  useLayoutEffect(() => {
    if (!ready) return;
    // A restored session already has the HTML curtain. Replay only on sign-in.
    if (initialCurtain && userId && userId !== previousUser.current &&
        renderedFor !== undefined && !reduceMotion && online) {
      crowdDispose.current?.();
      crowdDispose.current = null;
      activeCurtain.current?.remove();
      const next = initialCurtain.cloneNode(true) as HTMLElement;
      next.classList.remove("is-leaving");
      document.body.append(next);
      activeCurtain.current = next;
      const nextCanvas = next.querySelector<HTMLCanvasElement>(".startup-crowd-canvas");
      if (nextCanvas) {
        crowdDispose.current = mountCrowdCanvas(nextCanvas, next);
      }
    }
    previousUser.current = userId;
    activeCurtain.current?.classList.toggle("over-workspace", !landing);
    activeCurtain.current?.classList.toggle("workspace-timing", Boolean(userId) && !landing && path !== "/demo");
  }, [ready, userId, renderedFor, reduceMotion, online, landing, path]);

  useLayoutEffect(() => {
    const curtain = activeCurtain.current;
    if (!curtain?.isConnected) return;
    if (!online || (renderedFor === userId && reduceMotion)) {
      crowdDispose.current?.();
      crowdDispose.current = null;
      curtain.remove();
      return;
    }
    if (renderedFor !== userId) return;

    let cancelled = false;
    async function finishStartup(element: HTMLElement) {
      const sequence = element.querySelector(".startup-word-list")?.getAnimations()[0];
      try {
        await sequence?.finished;
        if (cancelled) return;
        element.classList.add("is-leaving");
        const lift = element.getAnimations()[0];
        await lift?.finished;
      } catch {
        // Changing motion preferences can cancel an in-flight CSS animation.
      } finally {
        if (!cancelled) {
          crowdDispose.current?.();
          crowdDispose.current = null;
          element.remove();
        }
      }
    }
    void finishStartup(curtain);
    return () => { cancelled = true; };
  }, [online, renderedFor, userId, reduceMotion]);

  if (!online) return <Offline />;

  return (
    <Suspense fallback={renderedFor !== undefined ? <BootScreen /> : null}>
      <App onReady={setRenderedFor} />
    </Suspense>
  );
}

function ProtectedRedirect() {
  const loc = useLocation();
  return <Navigate to={buildAuthRedirect(loc.pathname, loc.search, loc.hash)} replace />;
}

function App({ onReady }: StartupProps) {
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
        <Route path="/*" element={<Workspace key={user.id} />} />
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
      <TooltipProvider delayDuration={180}>
        <QueryClientProvider client={qc}>
          <BrowserRouter>
            <Startup />
            <ResponsiveToaster />
          </BrowserRouter>
        </QueryClientProvider>
      </TooltipProvider>
    </MotionConfig>
  </ErrorBoundary>,
);
