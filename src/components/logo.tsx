import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Marca: un visor de enfoque (el "foco") con el punto en violeta timbre. Es la única pieza donde el
 * violeta no indica acción: identifica la marca y se repite en el favicon.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-8", className)} fill="none">
      <rect x="1" y="1" width="30" height="30" rx="7" fill="#16233F" />
      <path d="M9 13V9h4M19 9h4v4M23 19v4h-4M13 23H9v-4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="16" cy="16" r="3.4" fill="#B48AD8" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-md" aria-label="LicitaFoco, ir al inicio">
      <LogoMark />
      <span className={cn("text-[19px] font-extrabold tracking-[-0.02em] text-ink [font-stretch:88%]", compact && "sr-only sm:not-sr-only")}>
        LicitaFoco
      </span>
    </Link>
  );
}
