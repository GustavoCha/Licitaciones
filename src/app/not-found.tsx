import Link from "next/link";

import { AppShell } from "@/components/app-shell";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <p className="font-mono text-sm text-slate-600">Error 404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Página no encontrada</h1>
        <p className="mt-3 text-sm leading-6 text-slate-700">La dirección no existe o cambió.</p>
        <Link href="/" className={`${buttonVariants({ variant: "dark" })} mt-5`}>
          Volver al buscador
        </Link>
      </div>
    </AppShell>
  );
}
