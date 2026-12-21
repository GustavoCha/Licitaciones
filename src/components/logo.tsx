import Link from "next/link";

import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={cn("size-9 text-teal-600", className)}
      fill="none"
    >
      <circle cx="20" cy="20" r="16" stroke="currentColor" strokeWidth="2" />
      <circle cx="20" cy="20" r="9" stroke="currentColor" strokeWidth="2" opacity="0.45" />
      <path d="M20 4v5M36 20h-5M20 36v-5M4 20h5" stroke="currentColor" strokeWidth="2" />
      <path d="m25.8 13.7-3.2 8.9-8.9 3.2 3.2-8.9 8.9-3.2Z" fill="currentColor" />
      <circle cx="20" cy="20" r="2.2" fill="#0F172A" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="inline-flex min-h-11 items-center gap-3 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600">
      <LogoMark />
      {!compact && (
        <span>
          <span className="block text-[17px] font-bold tracking-[-0.02em] text-slate-950">LicitaFoco</span>
          <span className="block text-xs text-slate-600">Oportunidades públicas</span>
        </span>
      )}
    </Link>
  );
}
