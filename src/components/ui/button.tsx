import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-md px-4 text-sm font-semibold disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-stamp text-white hover:bg-stamp-strong",
        dark: "bg-ink text-white hover:bg-[#0d1830]",
        outline: "border border-rule bg-white text-ink hover:border-ink-3",
        ghost: "text-ink-2 hover:bg-paper hover:text-ink",
        link: "px-0 text-stamp underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 lg:h-10 lg:min-h-10",
        sm: "h-11 px-3 lg:h-9 lg:min-h-9",
        lg: "h-12 min-h-12 px-5 text-base",
        icon: "size-11 p-0",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : "button";
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { buttonVariants };
