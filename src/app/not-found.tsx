import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <p className="num text-sm font-semibold text-ink-2">Error 404</p>
        <h1 className="mt-2 text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">Página no encontrada</h1>
        <p className="mt-3 text-sm leading-6 text-ink-2">La dirección no existe o cambió.</p>
        <Link href="/" className={`${buttonVariants({ variant: "dark" })} mt-5`}>
          Volver al buscador
        </Link>
      </div>
    </AppShell>
  );
}
