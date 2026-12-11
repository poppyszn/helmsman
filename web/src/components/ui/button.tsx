import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/** One accent button per page (variant "default"). Everything else steps down. */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 rounded-[7px] font-medium whitespace-nowrap transition-[transform,background-color,filter,color] duration-150 ease-[cubic-bezier(0.34,1.45,0.64,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-40 active:scale-[0.96] select-none cursor-pointer",
  {
    variants: {
      variant: {
        default: "bg-accent text-accent-fg hover:brightness-110 shadow-[0_1px_0_rgba(255,255,255,0.18)_inset]",
        outline: "bg-surface-2 text-fg hover:bg-surface-3 shadow-[inset_0_0_0_1px_var(--line-strong)]",
        secondary: "bg-surface-3 text-fg hover:brightness-110",
        ghost: "text-zinc-400 hover:bg-surface-2 hover:text-fg",
        destructive: "bg-down/15 text-down hover:bg-down/25 font-semibold",
        prod: "bg-prod text-[#1a0d02] font-semibold hover:brightness-110",
      },
      size: {
        default: "h-9 px-4 text-[13px]",
        sm: "h-8 px-3 text-[13px]",
        xs: "h-7 px-2.5 text-xs",
        lg: "h-10 px-5 text-sm",
        icon: "size-8 p-0",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
