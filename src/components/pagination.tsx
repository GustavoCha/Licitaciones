import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { withPage, type RawSearchParams } from "@/lib/search-params";
import { cn } from "@/lib/utils";

export function Pagination({
  page,
  pageSize,
  total,
  raw,
}: {
  page: number;
  pageSize: number;
  total: number;
  raw: RawSearchParams;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  return (
    <nav className="mt-5 flex flex-wrap items-center justify-between gap-3" aria-label="Paginación">
      <p className="num text-sm text-slate-600">
        {start}–{end} de {total}
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={withPage(raw, page - 1) as Route} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            <ChevronLeft className="size-4" /> Anterior
          </Link>
        ) : null}
        {page < pages ? (
          <Link href={withPage(raw, page + 1) as Route} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            Siguiente <ChevronRight className="size-4" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
