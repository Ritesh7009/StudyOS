import type { KeyboardEvent } from "react";

/**
 * Handles Left/Right/Home/End keyboard navigation for WAI-ARIA tablists.
 */
export function onTabKeyDown<T extends string>(
  e: KeyboardEvent<HTMLDivElement>,
  tabs: readonly T[],
  current: T,
  onSelect: (next: T) => void,
) {
  const idx = tabs.indexOf(current);
  if (idx === -1) return;
  let nextIdx = -1;
  if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
  else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
  else if (e.key === "Home") nextIdx = 0;
  else if (e.key === "End") nextIdx = tabs.length - 1;
  if (nextIdx === -1) return;
  e.preventDefault();
  onSelect(tabs[nextIdx]);
  const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]');
  buttons[nextIdx]?.focus();
}
