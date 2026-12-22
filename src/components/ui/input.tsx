import * as React from "react";

import { cn } from "@/lib/utils";

export function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 w-full rounded-md border border-rule bg-white px-3 text-sm text-ink outline-none placeholder:text-ink-3 hover:border-ink-3 focus-visible:border-stamp focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-stamp/25 disabled:cursor-not-allowed disabled:opacity-50 lg:h-10",
        className,
      )}
      {...props}
    />
  );
}
