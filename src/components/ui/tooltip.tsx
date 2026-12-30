import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

export const TooltipProvider = TooltipPrimitive.Provider;

export function CurrioTooltip({
  label,
  shortcuts,
  side = "top",
  align = "center",
  sideOffset = 6,
  children,
}: {
  label: string;
  shortcuts?: string[];
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  sideOffset?: number;
  children: ReactNode;
}) {
  return (
    <TooltipPrimitive.Root delayDuration={180} disableHoverableContent>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          align={align}
          sideOffset={sideOffset}
          collisionPadding={8}
          className="fx-tooltip"
        >
          <span>{label}</span>
          {shortcuts && shortcuts.length > 0 && (
            <span className="fx-tooltip-keys" aria-hidden="true">
              {shortcuts.map((key) => (
                <kbd key={key}>{key === "Escape" ? "Esc" : key}</kbd>
              ))}
            </span>
          )}
          <TooltipPrimitive.Arrow className="fx-tooltip-arrow" width={9} height={5} />
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}
