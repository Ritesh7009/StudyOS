import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export type MenuItem = {
  label: string;
  icon?: ReactNode;
  onSelect: () => void | Promise<void>;
  destructive?: boolean;
  disabled?: boolean;
  separatorBefore?: boolean;
};

type Props = {
  label: string;
  items: MenuItem[];
  className?: string;
};

export default function ActionMenu({ label, items, className = "" }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const visibleItems = items.filter(Boolean);

  function updatePosition() {
    const btn = btnRef.current;
    const menu = menuRef.current;
    if (!btn || !menu) return;
    const rect = btn.getBoundingClientRect();
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 180;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = rect.right - mw;
    if (left < 8) left = Math.min(rect.left, vw - mw - 8);
    if (left + mw > vw - 8) left = Math.max(8, vw - mw - 8);
    let top = rect.bottom + 4;
    if (top + mh > vh - 8 && rect.top - mh - 4 >= 8) {
      top = rect.top - mh - 4;
    } else if (top + mh > vh - 8) {
      top = Math.max(8, vh - mh - 8);
    }
    setPos({ top, left, ready: true });
  }

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const firstEnabled = menuRef.current?.querySelector<HTMLButtonElement>(
      'button[role="menuitem"]:not(:disabled)',
    );
    firstEnabled?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent | TouchEvent) {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        btnRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        btnRef.current?.focus();
      }
    }
    function onScrollOrResize() {
      updatePosition();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  if (!visibleItems.length) return null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className={"btn ghost icon action-menu-trigger " + className}
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal />
      </button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label={label}
            className="action-menu-popover"
            style={{
              maxHeight: "calc(100dvh - 16px)", overflowY: "auto", top: pos.top,
              left: pos.left,
              visibility: pos.ready ? "visible" : "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              const buttons = [
                ...(menuRef.current?.querySelectorAll<HTMLButtonElement>(
                  'button[role="menuitem"]:not(:disabled)',
                ) || []),
              ];
              if (!buttons.length) return;
              const idx = buttons.indexOf(e.target as HTMLButtonElement);
              if (e.key === "ArrowDown") {
                e.preventDefault();
                buttons[(idx + 1) % buttons.length]?.focus();
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                buttons[(idx - 1 + buttons.length) % buttons.length]?.focus();
              } else if (e.key === "Home") {
                e.preventDefault();
                buttons[0]?.focus();
              } else if (e.key === "End") {
                e.preventDefault();
                buttons[buttons.length - 1]?.focus();
              } else if (e.key === "Tab") {
                setOpen(false);
              }
            }}
          >
            {visibleItems.map((item, idx) => (
              <div key={item.label + idx}>
                {item.separatorBefore && (
                  <div className="action-menu-sep" role="separator" />
                )}
                <button
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  className={
                    "action-menu-item" +
                    (item.destructive ? " is-destructive" : "")
                  }
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpen(false);
                    btnRef.current?.focus();
                    void Promise.resolve().then(item.onSelect).catch(e => toast.error(e instanceof Error ? e.message : "Action failed."));
                  }}
                >
                  {item.icon && (
                    <span className="action-menu-icon" aria-hidden>
                      {item.icon}
                    </span>
                  )}
                  <span className="truncate">{item.label}</span>
                </button>
              </div>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
