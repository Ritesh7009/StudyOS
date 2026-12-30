import * as Dialog from "@radix-ui/react-dialog";
import { X, Sun, Moon, RefreshCw } from "lucide-react";
import {
  useCallback,
  useRef,
  useEffect,
  useSyncExternalStore,
  type MouseEvent,
  type ReactNode,
} from "react";
import { Button } from "./button";
import { CurrioTooltip } from "./tooltip";
import { runThemeViewTransition } from "./skiper";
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
  tooltipSide = "top",
}: {
  pressed?: boolean;
  title: string;
  onClick: (event?: MouseEvent<HTMLButtonElement>) => void;
  children: ReactNode;
  disabled?: boolean;
  tooltip?: boolean;
  shortcuts?: string[];
  tooltipSide?: "top" | "right" | "bottom" | "left";
}) {
  const button = (
    <Button
      type="button"
      variant="ghost"
      className={tooltip ? "icon icon-with-hint" : "icon"}
      title={tooltip ? undefined : title}
      aria-label={title}
      aria-pressed={pressed}
      aria-keyshortcuts={shortcuts?.join(" ")}
      disabled={disabled}
      onClick={(e) => onClick(e)}
    >
      {children}
    </Button>
  );

  if (!tooltip || disabled) return button;
  return (
    <CurrioTooltip label={title} shortcuts={shortcuts} side={tooltipSide}>
      {button}
    </CurrioTooltip>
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
function applyThemeImmediate(mode: ThemeMode) {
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
export function applyThemeMode(
  mode: ThemeMode,
  origin?: { clientX: number; clientY: number } | null,
) {
  const currentLight = document.documentElement.classList.contains("light");
  const nextLight = resolveLightTheme(mode);
  if (origin && currentLight !== nextLight) {
    runThemeViewTransition(() => applyThemeImmediate(mode), origin);
    return;
  }
  applyThemeImmediate(mode);
}
export function toggleTheme(
  origin?: { clientX: number; clientY: number } | null,
) {
  const next: ThemeMode = document.documentElement.classList.contains("light")
    ? "dark"
    : "light";
  runThemeViewTransition(() => applyThemeImmediate(next), origin);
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
    <Icon
      title="Toggle theme"
      tooltip
      onClick={(e) => {
        const origin =
          e && (e.clientX > 0 || e.clientY > 0)
            ? { clientX: e.clientX, clientY: e.clientY }
            : null;
        toggleTheme(origin);
      }}
    >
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

const openModalStack = new Set<string>();
const modalStackListeners = new Set<() => void>();
function notifyModalStack() {
  modalStackListeners.forEach((fn) => fn());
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
  const stackIdRef = useRef<string>("");
  if (!stackIdRef.current) {
    stackIdRef.current = Math.random().toString(36).slice(2);
  }
  const behind = useSyncExternalStore(
    (listener) => {
      modalStackListeners.add(listener);
      return () => {
        modalStackListeners.delete(listener);
      };
    },
    () => {
      const list = Array.from(openModalStack);
      const idx = list.indexOf(stackIdRef.current);
      return idx !== -1 && idx < list.length - 1;
    },
  );
  useEffect(() => {
    const id = stackIdRef.current;
    openModalStack.add(id);
    notifyModalStack();
    return () => {
      openModalStack.delete(id);
      notifyModalStack();
    };
  }, []);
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
          data-stack-behind={behind ? "true" : undefined}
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
