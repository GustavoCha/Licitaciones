import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 px-4">
      <div className="max-w-md text-center">
        <p className="font-mono text-sm text-teal-700">404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Licitación no encontrada</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">
          Puede estar fuera de la ventana pública de 7 días o el código no existe.
        </p>
        <Link href="/" className={`${buttonVariants({ variant: "dark" })} mt-5`}>
          Volver al buscador
        </Link>
      </div>
    </main>
  );
}
