import { create } from "zustand";

export type ConfirmOption = {
  title: string;
  itemName?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Optional secondary action shown beside confirm (e.g. "Move lessons first") */
  secondaryLabel?: string;
  onSecondary?: () => void | Promise<void>;
  /** Optional async handler; when supplied, dialog stays open and locked with progress until it settles */
  onConfirm?: (report: (label: string, percent?: number) => void) => Promise<void>;
  /** Optional extra content rendered inside dialog body (kept minimal/text) */
  consequences?: string[];
};

type State = {
  current: ConfirmOption | null;
  busy: boolean;
  progressLabel: string;
  progressPercent: number | null;
  error: string | null;
  resolve: ((confirmed: boolean) => void) | null;
  open: (opts: ConfirmOption) => Promise<boolean>;
  setProgress: (label: string, percent?: number) => void;
  setBusy: (busy: boolean) => void;
  setError: (error: string | null) => void;
  finish: (result: boolean) => void;
};

export const useConfirm = create<State>((set, get) => ({
  current: null,
  busy: false,
  progressLabel: "",
  progressPercent: null,
  error: null,
  resolve: null,
  open: (opts) =>
    new Promise<boolean>((resolve) => {
      const prev = get().resolve;
      if (prev) prev(false);
      set({
        current: opts,
        busy: false,
        progressLabel: "",
        progressPercent: null,
        error: null,
        resolve,
      });
    }),
  setProgress: (progressLabel, percent) =>
    set({
      progressLabel,
      progressPercent:
        typeof percent === "number" && Number.isFinite(percent)
          ? Math.max(0, Math.min(100, Math.round(percent)))
          : null,
    }),
  setBusy: (busy) => set({ busy }),
  setError: (error) => set({ error }),
  finish: (result) => {
    const r = get().resolve;
    set({
      current: null,
      busy: false,
      progressLabel: "",
      progressPercent: null,
      error: null,
      resolve: null,
    });
    if (r) r(result);
  },
}));

/** Open an accessible, in-app confirmation modal (replaces window.confirm). */
export function confirmDialog(opts: ConfirmOption): Promise<boolean> {
  return useConfirm.getState().open(opts);
}
