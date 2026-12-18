export default function Loading() {
  return (
    <main className="min-h-dvh bg-slate-50 p-4 sm:p-8" aria-busy="true" aria-label="Cargando licitaciones">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="h-7 w-56 rounded bg-slate-200" />
        <div className="h-11 w-full rounded bg-slate-200" />
        <div className="grid gap-px overflow-hidden rounded-lg bg-slate-200 sm:grid-cols-3">
          {[1, 2, 3].map((item) => <div key={item} className="h-24 bg-white" />)}
        </div>
        <div className="h-72 rounded-lg border border-slate-200 bg-white" />
      </div>
    </main>
  );
}
