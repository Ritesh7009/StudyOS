import * as SelectPrimitive from "@radix-ui/react-select";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as DropdownMenuPrimitive from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { EASE_CURRIO } from "./Motion";

/* ── Radix Select ─────────────────────────────────────────────────────────── */
export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;
export const SelectGroup = SelectPrimitive.Group;

export function SelectTrigger({
  className = "",
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  return (
    <SelectPrimitive.Trigger
      className={"currio-select-trigger " + className}
      {...props}
    >
      <span className="truncate">{children}</span>
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-70" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className = "",
  children,
  position = "popper",
  sideOffset = 6,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        sideOffset={sideOffset}
        className={"currio-select-content " + className}
        {...props}
      >
        <SelectPrimitive.ScrollUpButton className="currio-select-scroll">
          <ChevronUp className="w-3.5 h-3.5" />
        </SelectPrimitive.ScrollUpButton>
        <SelectPrimitive.Viewport className="currio-select-viewport">
          {children}
        </SelectPrimitive.Viewport>
        <SelectPrimitive.ScrollDownButton className="currio-select-scroll">
          <ChevronDown className="w-3.5 h-3.5" />
        </SelectPrimitive.ScrollDownButton>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className = "",
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={"currio-select-item " + className}
      {...props}
    >
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <SelectPrimitive.ItemIndicator className="currio-select-indicator">
        <Check className="w-3.5 h-3.5" />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  );
}

/* ── Radix Tabs ───────────────────────────────────────────────────────────── */
export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className = "",
  variant = "underline",
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
  variant?: "underline" | "segmented";
}) {
  return (
    <TabsPrimitive.List
      className={
        (variant === "segmented"
          ? "currio-tabs-segmented "
          : "currio-tabs-underline ") + className
      }
      {...props}
    />
  );
}

export function TabsTrigger({
  className = "",
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={"currio-tab-trigger " + className}
      {...props}
    />
  );
}

export function TabsContent({
  className = "",
  ...props
}: ComponentPropsWithoutRef<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={"currio-tab-content " + className}
      {...props}
    />
  );
}

/* ── Radix Switch ─────────────────────────────────────────────────────────── */
export function Switch({
  className = "",
  ...props
}: ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root className={"currio-switch " + className} {...props}>
      <SwitchPrimitive.Thumb className="currio-switch-thumb" />
    </SwitchPrimitive.Root>
  );
}

/* ── Radix Checkbox ───────────────────────────────────────────────────────── */
export function Checkbox({
  className = "",
  ...props
}: ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={"currio-checkbox " + className}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="currio-checkbox-indicator">
        <Check className="w-3 h-3" strokeWidth={2.6} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/* ── Radix Popover ────────────────────────────────────────────────────────── */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export function PopoverContent({
  className = "",
  sideOffset = 6,
  align = "start",
  ...props
}: ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        className={"currio-popover " + className}
        {...props}
      />
    </PopoverPrimitive.Portal>
  );
}

/* ── Radix Tooltip ────────────────────────────────────────────────────────── */
export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({
  className = "",
  sideOffset = 6,
  ...props
}: ComponentPropsWithoutRef<typeof TooltipPrimitive.Content>) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={"currio-tooltip " + className}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}

/* ── Radix DropdownMenu ───────────────────────────────────────────────────── */
export const DropdownMenu = DropdownMenuPrimitive.Root;
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownMenuContent({
  className = "",
  sideOffset = 6,
  align = "end",
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Content>) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        sideOffset={sideOffset}
        align={align}
        className={"currio-menu " + className}
        {...props}
      />
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  className = "",
  destructive = false,
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Item> & {
  destructive?: boolean;
}) {
  return (
    <DropdownMenuPrimitive.Item
      className={
        "currio-menu-item " + (destructive ? "is-destructive " : "") + className
      }
      {...props}
    />
  );
}

export function DropdownMenuSeparator({
  className = "",
  ...props
}: ComponentPropsWithoutRef<typeof DropdownMenuPrimitive.Separator>) {
  return (
    <DropdownMenuPrimitive.Separator
      className={"currio-menu-sep " + className}
      {...props}
    />
  );
}

/* ── Sleek Animated Progress Bar ──────────────────────────────────────────── */
export function ProgressBar({
  value,
  max = 100,
  label,
  tone = "accent",
  height = 5,
  className = "",
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: "accent" | "green" | "amber";
  height?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const safeMax = Math.max(1, max);
  const pct = Math.max(0, Math.min(100, (value / safeMax) * 100));
  return (
    <div
      className={"currio-progress-track " + className}
      style={{ height }}
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <motion.div
        className={"currio-progress-fill tone-" + tone}
        initial={reduced ? { scaleX: pct / 100 } : { scaleX: 0 }}
        animate={{ scaleX: pct / 100 }}
        transition={reduced ? { duration: 0 } : { duration: 0.45, ease: EASE_CURRIO }}
      />
    </div>
  );
}

/* ── Reusable Surface Header / Section Kicker (zero-pill) ─────────────────── */
export function Kicker({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <p className={"currio-kicker " + className}>{children}</p>;
}
