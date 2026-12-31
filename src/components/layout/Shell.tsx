import StudyReminders from "./StudyReminders";
import { useRef, useState, type ReactNode, useEffect } from "react";
import { NavLink, Link, useLocation } from "react-router-dom";
import {
  X,
  ListPlus,
  BookOpen,
  Route,
  CalendarDays,
  NotebookPen,
  Code2,
  Layers,
  Library,
  ChartNoAxesColumn,
  Settings,
  Search,
  Plus,
  LogOut,
  Bookmark,
  CircleHelp,
  PlayCircle,
  ChevronRight,
  MessageSquarePlus,
  Home as HomeIcon,
} from "lucide-react";
import { sendEmailVerification } from "firebase/auth";
import { motion, AnimatePresence } from "motion/react";
import { toast } from "sonner";
import { auth } from "../../lib/firebase";
import { Icon, Logo, Theme } from "../ui/common";
import { Button } from "../ui/button";
import { EASE_CURRIO, SPRING_SNAPPY } from "../ui/Motion";
import { DynamicIsland } from "../ui/effects";
import { AnimatedSidebarGlyph } from "../ui/skiper";
import { collectDeviceDrafts } from "../../lib/storage";
import { confirmDialog } from "../../stores/confirm";
import { accept, save, useAuth, useData } from "../../services/api";
import { formatShortcutHint } from "../../lib/validation";
import type { Summary } from "../../types";

export const primaryNav = [
  ["", "Home", HomeIcon, ["/"]],
  ["courses", "Learn", BookOpen, ["/courses", "/paths"]],
  ["library", "Library", Library, ["/library", "/notes", "/resources", "/bookmarks"]],
  ["practice", "Practice", Code2, ["/practice", "/revision", "/mistakes"]],
  ["planner", "Plan", CalendarDays, ["/planner", "/quick-study"]],
] as const;

export const navGroups = [
  {
    label: "Navigate",
    items: primaryNav.map(([p, label, I]) => [p, label, I] as const),
  },
  {
    label: "Workspace",
    items: [
      ["analytics", "Analytics", ChartNoAxesColumn],
      ["feedback", "Send feedback", MessageSquarePlus],
    ],
  },
] as const;

export const nav = [
  ["", "Home", HomeIcon] as const,
  ["courses", "My Courses", BookOpen] as const,
  ["paths", "Learning Paths", Route] as const,
  ["library", "Library", Library] as const,
  ["notes", "Notes", NotebookPen] as const,
  ["resources", "Resources", Library] as const,
  ["bookmarks", "Bookmarks", Bookmark] as const,
  ["practice", "Practice", Code2] as const,
  ["revision", "Revision", Layers] as const,
  ["mistakes", "Mistake Notebook", Code2] as const,
  ["planner", "Plan", CalendarDays] as const,
  ["quick-study", "Quick Study", PlayCircle] as const,
  ["analytics", "Analytics", ChartNoAxesColumn] as const,
  ["feedback", "Send feedback", MessageSquarePlus] as const,
  ["settings", "Settings", Settings] as const,
  ["help", "Help & Docs", CircleHelp] as const,
];

const SIDEBAR_KEY = "currio:sidebar-collapsed";

export default function Shell({
  children,
  command,
}: {
  children: ReactNode;
  command: (mode: string) => void;
}) {
  const [profile, menu] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!mobileOpen) return;
    const narrow = matchMedia("(max-width: 820px)");
    const close = () => setMobileOpen(false);
    narrow.addEventListener("change", close);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.querySelector<HTMLElement>("a")?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      narrow.removeEventListener("change", close);
      trigger.current?.focus();
    };
  }, [mobileOpen]);
  const [compact, setCompact] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [verifying, setVerifying] = useState(false);
  const user = useAuth((s) => s.user)!;
  const loc = useLocation();
  const recent = useData<Summary[]>("courses");
  const lastCourse = recent.data?.find((c) => c.lastLessonId && c.count > 0);
  const shortcutHint = formatShortcutHint();

  useEffect(() => {
    menu(false);
    setMobileOpen(false);
  }, [loc.pathname]);

  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMobileOpen(false);
        menu(false);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  function toggleSidebar() {
    if (matchMedia("(max-width: 820px)").matches) {
      trigger.current = document.activeElement as HTMLElement;
      setMobileOpen((v) => !v);
      return;
    }
    setCompact((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_KEY, next ? "1" : "0");
      } catch {
        // ignore storage failures
      }
      return next;
    });
  }

  const segments = loc.pathname.split("/").filter(Boolean);
  const rootSeg = segments[0] || "";
  const rootLabel = nav.find((n) => n[0] === rootSeg)?.[1] || "Overview";
  const subLabel =
    segments[0] === "courses" && segments[2] === "build"
      ? "Course Builder"
      : segments[0] === "courses" && segments[1]
        ? "Course Overview"
        : "";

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
      else
        toast.info("Email is not verified yet. Open the link in your inbox.");
    } catch (e) {
      toast.error((e as Error).message || "Could not refresh account status.");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div
      className={
        "shell" + (mobileOpen ? " toggle" : "") + (compact ? " is-compact" : "")
      }
    >
      <DynamicIsland uid={user.id} fallbackCourseId={lastCourse?.id} />
      {mobileOpen && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside ref={drawer} className="sidebar" aria-label="Primary navigation">
        <div className="sidebar-brand">
          <Link to="/" aria-label="Currio home" title="Currio">
            <Logo />
          </Link>
          {mobileOpen && (
            <Icon title="Close sidebar" onClick={() => setMobileOpen(false)}>
              <X />
            </Icon>
          )}
        </div>

        <Button
          variant="secondary"
          className="sidebar-search"
          title={`Search workspace (${shortcutHint})`}
          aria-label="Search workspace"
          onClick={() => {
            setMobileOpen(false);
            command("search");
          }}
        >
          <Search />
          <span className="search-label">Search</span>
          <span className="grow search-label" />
          <kbd>{shortcutHint}</kbd>
        </Button>

        {mobileOpen && (
          <Button asChild className="sidebar-import">
            <Link to="/courses/import?method=playlist">
              <ListPlus /> Import playlist
            </Link>
          </Button>
        )}

        <nav className="fx-edge-scroll">
          {navGroups.map((group) => (
            <div key={group.label}>
              <small>{group.label}</small>
              {group.items.map(([path, label, I]) => {
                const matchDef = primaryNav.find((p) => p[0] === path);
                const isActive = matchDef
                  ? matchDef[3].some((prefix) =>
                      prefix === "/"
                        ? rootSeg === ""
                        : loc.pathname === prefix ||
                          loc.pathname.startsWith(prefix + "/"),
                    )
                  : path
                    ? rootSeg === path
                    : rootSeg === "";
                return (
                  <NavLink
                    key={path}
                    onClick={() => setMobileOpen(false)}
                    end={!path}
                    to={"/" + path}
                    title={compact ? label : undefined}
                    aria-label={compact ? label : undefined}
                    className={isActive ? "nav-item active" : "nav-item"}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-bg"
                        className="sidebar-active-pill"
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                      />
                    )}
                    <I />
                    <span className="nav-label">{label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="row justify-between !gap-1 sidebar-bottom-actions">
            <NavLink
              to="/settings"
              className="btn ghost row !px-2 !min-h-[34px] flex-1 min-w-0"
              title="Settings"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="nav-label truncate text-[13px]">Settings</span>
            </NavLink>
            <Theme />
          </div>

          <AnimatePresence>
            {profile && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: EASE_CURRIO }}
                className="profile-popover stack card !p-2.5 !gap-1.5 text-xs"
              >
                <small className="truncate font-medium px-1">{user.email}</small>
                <NavLink
                  to="/bookmarks"
                  className="row py-1 px-1.5 rounded interactive"
                >
                  <Bookmark className="w-3.5 h-3.5" /> Bookmarks
                </NavLink>
                <NavLink
                  to="/analytics"
                  className="row py-1 px-1.5 rounded interactive"
                >
                  <ChartNoAxesColumn className="w-3.5 h-3.5" /> Analytics
                </NavLink>
                <NavLink
                  to="/feedback"
                  className="row py-1 px-1.5 rounded interactive"
                >
                  <MessageSquarePlus className="w-3.5 h-3.5" /> Send feedback
                </NavLink>
                <NavLink
                  to="/help"
                  className="row py-1 px-1.5 rounded interactive"
                >
                  <CircleHelp className="w-3.5 h-3.5" /> Help &amp; docs
                </NavLink>
                <button
                  type="button"
                  className="row py-1 px-1.5 rounded interactive text-left text-[var(--danger)]"
                  onClick={async () => {
                    const hasDrafts = collectDeviceDrafts(user.id).some(d =>
                      /:(note|practice)-draft:/.test(d.key) ||
                      (d.value && typeof d.value === "object" && "draft" in d.value && typeof d.value.draft === "string"));
                    if (hasDrafts && !await confirmDialog({
                      title:"Sign out and clear local drafts?",
                      description:"This device has note or practice drafts. Save or export them before signing out to keep your work.",
                      confirmLabel:"Clear drafts and sign out", cancelLabel:"Keep editing", destructive:true,
                    })) return;
                    if (await save("auth/logout", {}, "POST", false)) {
                      accept();
                      location.replace("/");
                    }
                  }}
                >
                  <LogOut className="w-3.5 h-3.5" /> Sign out
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="row !gap-1">
            <button
              type="button"
              className="profile-btn grow"
              aria-label="Profile menu"
              aria-expanded={profile}
              title={compact ? user.name : undefined}
              onClick={() => menu(!profile)}
            >
              <b className="avatar">{user.name[0]?.toUpperCase() || "U"}</b>
              <span className="profile-text truncate text-[13px] font-medium">
                {user.name}
              </span>
            </button>
          </div>
        </div>
      </aside>

      <section className="content" inert={mobileOpen}>
        <header className="bar row">
          <Icon
            title={compact && !mobileOpen ? "Expand sidebar" : "Toggle sidebar"}
            tooltip
            tooltipSide="bottom"
            onClick={toggleSidebar}
          >
            <AnimatedSidebarGlyph compact={compact} />
          </Icon>

          <div className="breadcrumb grow" aria-label="Breadcrumb">
            {subLabel ? (
              <>
                <Link to={"/" + rootSeg} className="truncate shrink-0">
                  {rootLabel}
                </Link>
                <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                <span className="breadcrumb-current truncate">{subLabel}</span>
              </>
            ) : (
              <span className="breadcrumb-current truncate">{rootLabel}</span>
            )}
          </div>

          {lastCourse && (
            <Button variant="ghost" asChild className="hidden sm:inline-flex">
              <Link
                to={
                  "/courses/" +
                  lastCourse.id +
                  "/learn/" +
                  lastCourse.lastLessonId
                }
              >
                <PlayCircle />
                Resume
              </Link>
            </Button>
          )}
          <StudyReminders key={user.id} uid={user.id} />
          <Button onClick={() => command("create")}>
            <Plus />
            Create
          </Button>
        </header>

        {user.emailVerified === false && (
          <div className="demo row wrap" role="status">
            <span className="grow">
              Verify your email ({user.email}) to unlock saving courses, notes,
              and progress.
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

      <nav inert={mobileOpen} className="mobile-bottom-nav" aria-label="Mobile navigation">
        {primaryNav.map(([path, label, I, prefixes]) => {
          const isActive = prefixes.some((prefix) =>
            prefix === "/"
              ? rootSeg === ""
              : loc.pathname === prefix ||
                loc.pathname.startsWith(prefix + "/"),
          );
          return (
            <NavLink
              key={path || "home"}
              end={!path}
              to={"/" + path}
              className={isActive ? "active relative" : "relative"}
              aria-current={isActive ? "page" : undefined}
            >
              {isActive && (
                <motion.span
                  layoutId="mobile-bottom-nav-indicator"
                  className="absolute top-0 left-3 right-3 h-[2px] rounded-full bg-[var(--accent)]"
                  transition={SPRING_SNAPPY}
                  aria-hidden="true"
                />
              )}
              <I className="w-5 h-5" />
              <span>{label}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
