import { useConnectivity, Offline } from "./app/Offline";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { qc, refresh, useAuth } from "./services/api";
import { lazy, Suspense } from "react";
const Auth = lazy(() => import("./features/auth/Auth"));
const Workspace = lazy(() => import("./app/Workspace"));
import { Loading } from "./components/ui/common";
import "./styles/main.css";
if (localStorage.theme === "light")
  document.documentElement.classList.add("light");
if (navigator.onLine) void refresh();
else window.addEventListener("online", () => location.reload(), { once: true });
function App() {
  const online = useConnectivity();
  const { user, ready } = useAuth();
  if (!online) return <Offline />;
  if (!ready) return <Loading />;
  if (!user) return <Auth />;
  return <Workspace />;
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={qc}>
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <App />
      </Suspense>
      <Toaster richColors />
    </BrowserRouter>
  </QueryClientProvider>,
);
import "./styles/work.css";
import "./styles/study.css";
import "./styles/dashboard.css";
