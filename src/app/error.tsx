"use client";

import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-slate-50 px-4">
      <div className="max-w-md rounded-lg border border-slate-200 bg-white p-6 text-center">
        <AlertTriangle className="mx-auto size-6 text-red-700" />
        <h1 className="mt-3 text-xl font-bold text-slate-950">No pudimos cargar esta vista</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Los datos válidos almacenados no se eliminan por este error. Intenta consultar nuevamente.
        </p>
        <Button onClick={reset} className="mt-5">Reintentar</Button>
      </div>
    </main>
  );
}
