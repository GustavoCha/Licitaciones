import type { HTMLAttributes } from "react";

import { cn } from "@/lib/utils";

export function Badge({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn("inline-flex min-h-6 items-center rounded px-1.5 py-0.5 text-xs font-medium leading-4", className)}
      {...props}
    />
  );
}
