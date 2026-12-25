import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle, X } from "lucide-react";
import { Button } from "./button";
import { useConfirm } from "../../stores/confirm";

export default function ConfirmDialog() {
  const {
    current,
    busy,
    progressLabel,
    progressPercent,
    error,
    setBusy,
    setProgress,
    setError,
    finish,
  } = useConfirm();

  if (!current) return null;

  async function handleConfirm() {
    if (!current || busy) return;
    if (!current.onConfirm) {
      finish(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await current.onConfirm((label, percent) => setProgress(label, percent));
      finish(true);
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Error
          ? e.message
          : "Operation failed. Please try again.",
      );
    }
  }

  async function handleSecondary() {
    if (!current?.onSecondary || busy) return;
    setBusy(true);
    setError(null);
    try {
      await current.onSecondary();
      finish(false);
    } catch (e) {
      setBusy(false);
      setError(
        e instanceof Error
          ? e.message
          : "Operation failed. Please try again.",
      );
    }
  }

  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v && !busy) finish(false);
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay confirm-overlay" />
        <Dialog.Content
          className="modal confirm-modal stack"
          aria-describedby="confirm-dialog-desc"
          onEscapeKeyDown={(e) => {
            if (busy) e.preventDefault();
          }}
          onPointerDownOutside={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <div className="row">
            {current.destructive && (
              <AlertTriangle className="w-5 h-5 shrink-0 confirm-warn-icon" aria-hidden />
            )}
            <Dialog.Title className="grow">{current.title}</Dialog.Title>
            <Button
              type="button"
              variant="ghost"
              className="icon"
              aria-label="Close"
              disabled={busy}
              onClick={() => finish(false)}
            >
              <X />
            </Button>
          </div>

          <div id="confirm-dialog-desc" className="stack">
            {current.itemName && (
              <p className="font-medium break-words">“{current.itemName}”</p>
            )}
            <p className="text-sm">{current.description}</p>
            {current.consequences && current.consequences.length > 0 && (
              <ul className="confirm-list text-sm">
                {current.consequences.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </div>

          {busy && (
            <div className="stack !gap-1.5" role="status" aria-live="polite">
              <small>{progressLabel || "Working…"}</small>
              {progressPercent !== null ? (
                <progress value={progressPercent} max={100} className="w-full" />
              ) : (
                <div className="confirm-progress-bar" aria-hidden />
              )}
            </div>
          )}

          {error && (
            <p className="confirm-error text-sm" role="alert">
              {error}
            </p>
          )}

          <div className="row wrap justify-end !gap-2 mt-1">
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() => finish(false)}
            >
              {current.cancelLabel || "Cancel"}
            </Button>
            {current.secondaryLabel && current.onSecondary && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleSecondary()}
              >
                {current.secondaryLabel}
              </Button>
            )}
            <Button
              type="button"
              variant={current.destructive ? "destructive" : "default"}
              disabled={busy}
              onClick={() => void handleConfirm()}
            >
              {busy
                ? "Working…"
                : error
                  ? "Retry"
                  : current.confirmLabel || (current.destructive ? "Delete" : "Confirm")}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
