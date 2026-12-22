export default function QuickViewLoading() {
  return (
    <div className="space-y-4 px-4 py-6 sm:px-6" aria-busy="true">
      <p className="sr-only" role="status">
        Cargando licitación…
      </p>
      <h2 id="vista-rapida-titulo" className="sr-only">
        Cargando licitación
      </h2>
      <div className="h-4 w-48 rounded bg-paper" />
      <div className="h-8 w-full rounded bg-paper" />
      <div className="h-8 w-2/3 rounded bg-paper" />
      <div className="h-24 w-full rounded bg-paper" />
    </div>
  );
}
