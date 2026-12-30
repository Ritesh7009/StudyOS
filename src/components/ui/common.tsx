import * as Dialog from "@radix-ui/react-dialog";
import { X, Sun, Moon, RefreshCw } from "lucide-react";
import {
  useCallback,
  useRef,
  useState,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Button } from "./button";
import { formatDurationSeconds } from "../../lib/format";
export function Logo() {
  return (
    <div className="logo">
      <img
        src="/logo.svg"
        alt=""
        width="34"
        height="34"
      />
      <span className="logo-text">Currio</span>
    </div>
  );
}
export function Icon({
  pressed,
  title,
  onClick,
  children,
  disabled = false,
  tooltip = false,
  shortcuts,
}: {
  pressed?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  tooltip?: boolean;
  shortcuts?: string[];
}) {
  const [hintHovered, setHintHovered] = useState(false);
  const [hintFocused, setHintFocused] = useState(false);
  const [hintDismissed, setHintDismissed] = useState(false);

  useEffect(() => {
    if (!tooltip || hintDismissed || (!hintHovered && !hintFocused)) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") setHintDismissed(true);
    }
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [tooltip, hintHovered, hintFocused, hintDismissed]);

  return (
    <Button
      type="button"
      variant="ghost"
      className={tooltip ? "icon icon-with-hint" : "icon"}
      title={tooltip ? undefined : title}
      aria-label={title}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcuts?.join(" ")}
      data-hint-dismissed={tooltip && hintDismissed ? "" : undefined}
      onPointerEnter={tooltip ? (event) => {
        if (event.pointerType === "touch") return;
        setHintHovered(true);
        setHintDismissed(false);
      } : undefined}
      onPointerLeave={tooltip ? () => setHintHovered(false) : undefined}
      onFocus={tooltip ? () => {
        setHintFocused(true);
        setHintDismissed(false);
      } : undefined}
      onBlur={tooltip ? () => setHintFocused(false) : undefined}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
      {tooltip && (
        <span className="icon-hint" aria-hidden="true">
          {title}
          {shortcuts?.map((key) => (
            <kbd key={key}>{key === "Escape" ? "Esc" : key}</kbd>
          ))}
        </span>
      )}
    </Button>
  );
}
function subscribe(fn: () => void) {
  window.addEventListener("studyos:theme", fn);
  return () => window.removeEventListener("studyos:theme", fn);
}
export type ThemeMode = "dark" | "light" | "system";
export function resolveLightTheme(mode: string | null | undefined): boolean {
  if (mode === "light") return true;
  if (mode === "system") {
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: light)").matches
    );
  }
  return false;
}
export function applyThemeMode(mode: ThemeMode) {
  try {
    localStorage.theme = mode;
  } catch {
    // ignore storage errors
  }
  const isLight = resolveLightTheme(mode);
  document.documentElement.classList.toggle("light", isLight);
  const color = isLight ? "#FAFAFA" : "#0D0D10";
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", color));
  window.dispatchEvent(new Event("studyos:theme"));
}
export function toggleTheme() {
  const next: ThemeMode = document.documentElement.classList.contains("light")
    ? "dark"
    : "light";
  applyThemeMode(next);
}
export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribe, () => {
    try {
      const saved = localStorage.theme;
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {
      // Use the applied theme when storage is unavailable.
    }
    return document.documentElement.classList.contains("light") ? "light" : "dark";
  });
}

export function useLightTheme() {
  return useSyncExternalStore(subscribe, () =>
    document.documentElement.classList.contains("light"),
  );
}

export function Theme() {
  const light = useLightTheme();
  return (
    <Icon title="Toggle theme" onClick={toggleTheme}>
      <span className="theme-glyph" data-light={light} aria-hidden="true">
        <Sun />
        <Moon />
      </span>
    </Icon>
  );
}
const DIRTY_GUARDED_TITLES = [
  "New lesson",
  "Lesson properties",
  "Course settings",
  "Create course",
  "New module",
  "Rename module",
  "Edit module",
  "Create learning path",
  "Edit learning path",
  "Add practice item",
  "Edit practice item",
  "Add resource",
  "Edit resource",
  "New task",
  "Edit task",
  "Create flashcard from note",
  "New deck",
  "Edit deck",
  "New flashcard",
  "Edit flashcard",
  "Generate study plan",
  "Attach selected resources",
  "Import cards",
  "Study routines",
  "Edit study routine",
  "Create calendar schedule",
];

function snapshot(node: HTMLElement) {
  return JSON.stringify(
    Array.from(
      node.querySelectorAll<
        HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
      >("input,textarea,select"),
      (el) => [
        el.name,
        el instanceof HTMLInputElement &&
        ["checkbox", "radio"].includes(el.type)
          ? el.checked
          : el.value,
      ],
    ),
  );
}

export function Modal({
  title,
  close,
  children,
  wide = false,
  xl = false,
  lockClose = false,
  dirty: controlledDirty,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  xl?: boolean;
  lockClose?: boolean;
  dirty?: boolean;
}) {
  // Capture initial values once, including unchecked and unnamed controls.
  const host = useRef<HTMLDivElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const baseline = useRef("");
  const bind = useCallback((node: HTMLDivElement | null) => {
    host.current = node;
    if (node) baseline.current = snapshot(node);
  }, []);
  function isDirty() {
    if (controlledDirty !== undefined) return controlledDirty;
    return (
      DIRTY_GUARDED_TITLES.includes(title) &&
      !!host.current &&
      baseline.current !== snapshot(host.current)
    );
  }

  useEffect(() => {
    function warn(e: BeforeUnloadEvent) {
      if (isDirty() || lockClose) e.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  });

  async function dismiss() {
    if (lockClose) return;
    if (!isDirty()) {
      close();
      return;
    }
    const { confirmDialog } = await import("../../stores/confirm");
    const ok = await confirmDialog({
      title: "Discard unsaved changes?",
      description:
        "You have unsaved edits in this dialog. Closing now will discard them.",
      confirmLabel: "Discard changes",
      cancelLabel: "Keep editing",
      destructive: true,
    });
    if (ok) close();
  }
  return (
    <Dialog.Root open onOpenChange={(v) => !v && dismiss()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          ref={bind}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            opener.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            // This controlled dialog has no Radix Trigger to restore focus to.
            const target = opener.current;
            if (target?.isConnected && !target.matches(":disabled") && target !== document.body) {
              event.preventDefault();
              target.focus({ preventScroll: true });
            }
          }}
          className={"modal stack" + (xl ? " xl" : wide ? " wide" : "")}
          aria-describedby={undefined}
        >
          <div className="row">
            <Dialog.Title>{title}</Dialog.Title>
            <span className="grow" />
            <Icon title="Close" disabled={lockClose} onClick={dismiss}>
              <X />
            </Icon>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Loading({ error }: { error?: Error | null }) {
  return error ? (
    <div className="card stack" role="alert">
      {error.message}
      <Button onClick={() => location.reload()}>
        <RefreshCw />
        Retry
      </Button>
    </div>
  ) : (
    <div className="skeleton" aria-label="Loading" role="status" />
  );
}
export function values(form: HTMLFormElement) {
  return Object.fromEntries(new FormData(form)) as Record<string, string>;
}
export function time(n: number) {
  return [
    Math.floor(n / 3600) || null,
    Math.floor((n % 3600) / 60),
    Math.floor(n % 60),
  ]
    .filter((i) => i !== null)
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
}
export function mins(seconds: number) {
  return formatDurationSeconds(seconds);
}
