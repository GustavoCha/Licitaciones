import { AppShell } from "@/components/app-shell";

/** Esqueleto con la misma estructura que la portada (F-14), sin animaciones decorativas. */
export default function Loading() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7" aria-busy="true">
        <p className="sr-only" role="status">
          Cargando licitaciones…
        </p>
        <div className="h-8 w-72 max-w-full rounded bg-slate-100" />
        <div className="mt-2 h-4 w-64 max-w-full rounded bg-slate-100" />
        <div className="mt-5 h-11 w-full rounded-md border border-slate-200" />
        <div className="mt-5 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-4">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="h-24 bg-white" />
          ))}
        </div>
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[288px_minmax(0,1fr)] lg:gap-6">
          <div className="hidden h-[480px] rounded-lg border border-slate-200 bg-slate-50 lg:block" />
          <div>
            <div className="mb-3 h-6 w-48 rounded bg-slate-100" />
            <div className="divide-y divide-slate-200 rounded-lg border border-slate-200">
              {[1, 2, 3].map((item) => (
                <div key={item} className="space-y-3 px-4 py-5 sm:px-5">
                  <div className="h-5 w-40 rounded bg-slate-100" />
                  <div className="h-6 w-full max-w-xl rounded bg-slate-100" />
                  <div className="h-4 w-2/3 rounded bg-slate-100" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
