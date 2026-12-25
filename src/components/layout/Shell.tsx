import { useState, type ReactNode, useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutGrid,
  BookOpen,
  Route,
  CalendarDays,
  NotebookPen,
  Code2,
  Layers,
  Library,
  ChartNoAxesColumn,
  Settings,
  PanelLeft,
  Search,
  Plus,
  LogOut,
  Bookmark,
  CircleHelp,
  PlayCircle,
} from "lucide-react";
import { sendEmailVerification } from "firebase/auth";
import { toast } from "sonner";
import { auth } from "../../lib/firebase";
import { Icon, Logo, Theme } from "../ui/common";
import { Button } from "../ui/button";
import { accept, save, useAuth, useData } from "../../services/api";
import type { Summary } from "../../types";

export const navGroups = [
  {
    label: "Workspace",
    items: [
      ["", "Overview", LayoutGrid],
      ["courses", "My Courses", BookOpen],
      ["paths", "Learning Paths", Route],
      ["planner", "Study Planner", CalendarDays],
    ],
  },
  {
    label: "Study",
    items: [
      ["notes", "Notes", NotebookPen],
      ["practice", "Practice", Code2],
      ["revision", "Revision", Layers],
      ["resources", "Resources", Library],
    ],
  },
  {
    label: "Insights",
    items: [["analytics", "Analytics", ChartNoAxesColumn]],
  },
  {
    label: "System",
    items: [["settings", "Settings", Settings]],
  },
] as const;

export const nav = [
  ...navGroups.flatMap((g) => g.items.map(([p, t, I]) => [p, t, I] as const)),
  ["bookmarks", "Bookmarks", Bookmark] as const,
  ["help", "Help & Docs", CircleHelp] as const,
];

export default function Shell({
  children,
  command,
}: {
  children: ReactNode;
  command: (mode: string) => void;
}) {
  const [profile, menu] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const user = useAuth((s) => s.user)!;
  const loc = useLocation();
  const recent = useData<Summary[]>("courses?limit=1");
  const lastCourse = recent.data?.find((c) => c.accessed);

  useEffect(() => {
    menu(false);
    if (matchMedia("(max-width: 820px)").matches) setCollapsed(false);
  }, [loc]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setCollapsed(false);
        menu(false);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const currentLabel =
    nav.find((n) => n[0] === (loc.pathname.split("/")[1] || ""))?.[1] ||
    "Overview";

  async function resendVerification() {
    if (!auth.currentUser) return;
    setVerifying(true);
    try {
      await sendEmailVerification(auth.currentUser);
      toast.success("Verification email sent. Check your inbox.");
    } catch (e) {
      toast.error((e as Error).message || "Could not send verification email.");
    } finally {
      setVerifying(false);
    }
  }

  async function refreshVerification() {
    if (!auth.currentUser) return;
    setVerifying(true);
    try {
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
      const updated = auth.currentUser.emailVerified;
      useAuth.setState((s) =>
        s.user ? { user: { ...s.user, emailVerified: updated } } : s,
      );
      if (updated) toast.success("Email verified. You can now save changes.");
      else toast.info("Email is not verified yet. Open the link in your inbox.");
    } catch (e) {
      toast.error((e as Error).message || "Could not refresh account status.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className={"shell " + (collapsed ? "toggle" : "")}>
      {collapsed && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => setCollapsed(false)}
        />
      )}
      <aside className="sidebar" aria-label="Primary navigation">
        <Logo />
        <Button variant="secondary" onClick={() => command("search")}>
          <Search />
          <span>Search</span>
          <span className="grow" />
          <kbd>⌘K</kbd>
        </Button>
        <nav>
          {navGroups.map((group) => (
            <div key={group.label}>
              <small>{group.label}</small>
              {group.items.map(([path, label, I]) => (
                <NavLink key={path} end={!path} to={"/" + path}>
                  <I />
                  <span>{label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        {profile && (
          <div className="stack card">
            <small className="truncate">{user.email}</small>
            <NavLink to="/bookmarks" className="row text-xs">
              <Bookmark /> Bookmarks
            </NavLink>
            <NavLink to="/settings" className="row text-xs">
              <Settings /> Account settings
            </NavLink>
            <NavLink to="/help" className="row text-xs">
              <CircleHelp /> Help & docs
            </NavLink>
          </div>
        )}
        <div className="row profile">
          <button
            type="button"
            className="grow row"
            aria-label="Profile menu"
            aria-expanded={profile}
            onClick={() => menu(!profile)}
          >
            <b className="avatar">{user.name[0]?.toUpperCase() || "U"}</b>
            <span className="truncate text-sm font-medium">{user.name}</span>
          </button>
          <Icon
            title="Sign out"
            onClick={async () => {
              if (await save("auth/logout", {}, "POST", false)) {
                accept();
                location.replace("/");
              }
            }}
          >
            <LogOut />
          </Icon>
        </div>
      </aside>
      <section className="content">
        <header className="bar row">
          <Icon title="Toggle navigation" onClick={() => setCollapsed(!collapsed)}>
            <PanelLeft />
          </Icon>
          <span className="truncate text-sm font-medium">{currentLabel}</span>
          <span className="grow" />
          {lastCourse && (
            <Button variant="ghost" asChild className="hidden sm:inline-flex">
              <NavLink to={"/courses/" + lastCourse.id + "/learn/current"}>
                <PlayCircle />
                Resume
              </NavLink>
            </Button>
          )}
          <Theme />
          <Button onClick={() => command("create")}>
            <Plus />
            Create
          </Button>
        </header>
        {user.emailVerified === false && (
          <div className="demo row wrap" role="status">
            <span className="grow">
              Verify your email ({user.email}) to unlock saving courses, notes, and progress.
            </span>
            <Button
              variant="secondary"
              disabled={verifying}
              onClick={resendVerification}
            >
              Resend email
            </Button>
            <Button
              variant="ghost"
              disabled={verifying}
              onClick={refreshVerification}
            >
              Refresh status
            </Button>
          </div>
        )}
        <main className="page">{children}</main>
      </section>
    </div>
  );
}
