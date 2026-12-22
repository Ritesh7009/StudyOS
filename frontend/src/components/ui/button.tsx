import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";
import { clsx } from "clsx";
import type { ComponentProps } from "react";
const variants = cva(
  "btn inline-flex items-center justify-center gap-2 font-medium transition-colors disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "primary",
        secondary: "secondary",
        ghost: "ghost",
        destructive: "danger",
      },
    },
    defaultVariants: { variant: "default" },
  },
);
export function Button({
  className,
  variant,
  asChild,
  ...props
}: ComponentProps<"button"> &
  VariantProps<typeof variants> & { asChild?: boolean }) {
  const Tag = asChild ? Slot : "button";
  return (
    <Tag
      className={twMerge(clsx(variants({ variant }), className))}
      {...props}
    />
  );
}
