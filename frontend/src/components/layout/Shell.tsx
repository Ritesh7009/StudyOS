import { useState, type ReactNode, useEffect } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutGrid,
  BookOpen,
  Route,
  Library,
  CalendarDays,
  NotebookPen,
  Bookmark,
  ChartNoAxesColumn,
  Settings,
  CircleHelp,
  PanelLeft,
  Search,
  Plus,
  LogOut,
} from "lucide-react";
import { Icon, Logo, Theme } from "../ui/common";
import { Button } from "../ui/button";
import { accept, save, useAuth } from "../../services/api";
export const nav = [
  ["", "Overview", LayoutGrid],
  ["courses", "My Courses", BookOpen],
  ["paths", "Learning Paths", Route],
  ["resources", "Resource Library", Library],
  ["planner", "Study Planner", CalendarDays],
  ["notes", "My Notes", NotebookPen],
  ["bookmarks", "Bookmarks", Bookmark],
  ["analytics", "Analytics", ChartNoAxesColumn],
  ["settings", "Settings", Settings],
  ["help", "Help & Documentation", CircleHelp],
] as const;
export default function Shell({
  children,
  command,
}: {
  children: ReactNode;
  command: (mode: string) => void;
}) {
  const [profile, menu] = useState(false),
    [toggle, set] = useState(false),
    user = useAuth((s) => s.user)!,
    loc = useLocation();
  useEffect(() => {
    menu(false);
    if (matchMedia("(max-width: 800px)").matches) set(false);
  }, [loc]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        set(false);
        menu(false);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <div className={"shell " + (toggle ? "toggle" : "")}>
      {toggle && (
        <button
          className="shade"
          aria-label="Close navigation"
          onClick={() => set(false)}
        />
      )}
      <aside className="sidebar">
        <Logo />
        <Button variant="secondary" onClick={() => command("search")}>
          <Search />
          Search
          <span className="grow" />
          <kbd>⌘ K</kbd>
        </Button>
        <nav>
          {nav.map(([path, label, I], i) => (
            <div key={path}>
              {i % 4 === 0 && (
                <small>{["Workspace", "Productivity", "System"][i / 4]}</small>
              )}
              <NavLink end={!path} to={"/" + path}>
                <I />
                {label}
              </NavLink>
            </div>
          ))}
        </nav>
        {profile && (
          <div className="stack card">
            <small className="truncate">
              {user.demo ? "Demo workspace" : user.email}
            </small>
            <NavLink to="/settings">Account settings</NavLink>
            <NavLink to="/help">Help & privacy</NavLink>
          </div>
        )}
        <div className="row profile">
          <button
            className="grow row"
            aria-label="Profile menu"
            aria-expanded={profile}
            onClick={() => menu(!profile)}
          >
            <b className="avatar">{user.name[0]}</b>
            <span className="truncate">{user.name}</span>
          </button>
          <Icon
            title="Sign out"
            onClick={async () => {
              if (
                user.demo &&
                !confirm("Delete this demo workspace and sign out?")
              )
                return;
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
          <Icon title="Toggle navigation" onClick={() => set(!toggle)}>
            <PanelLeft />
          </Icon>
          <span className="truncate">
            {nav.find((n) => n[0] === loc.pathname.split("/")[1])?.[1]}
          </span>
          <span className="grow" />
          <Theme />
          <Button onClick={() => command("create")}>
            <Plus />
            Create
          </Button>
        </header>
        {user.demo && (
          <div className="demo">
            Demo workspace · Temporary data is removed on sign out
          </div>
        )}
        <main className="page">{children}</main>
      </section>
    </div>
  );
}
