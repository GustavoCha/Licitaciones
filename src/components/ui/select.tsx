import * as React from "react";

import { cn } from "@/lib/utils";

export function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-11 w-full rounded-md border border-rule bg-white px-3 text-sm text-ink outline-none hover:border-ink-3 focus-visible:border-stamp focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-stamp/25 lg:h-10",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  );
}
