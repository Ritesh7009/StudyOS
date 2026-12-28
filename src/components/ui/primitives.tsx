import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { Check } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { ComponentPropsWithoutRef } from "react";
import { EASE_CURRIO } from "./Motion";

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

