import { AppShell } from "@/components/app-shell";

/** Esqueleto con la misma estructura que la portada (F-14), sin animaciones decorativas. */
export default function Loading() {
  return (
    <AppShell>
      <div className="border-b border-rule bg-white" aria-busy="true">
        <p className="sr-only" role="status">
          Cargando licitaciones…
        </p>
        <div className="mx-auto max-w-[1440px] px-4 pb-6 pt-6 sm:px-6 lg:px-8 lg:pt-9">
          <div className="h-12 w-[28rem] max-w-full rounded bg-paper" />
          <div className="mt-3 h-5 w-[36rem] max-w-full rounded bg-paper" />
          <div className="mt-6 h-14 w-full rounded-md border border-rule" />
          <div className="mt-7 grid h-40 grid-cols-7 gap-2 sm:grid-cols-14">
            {Array.from({ length: 14 }, (_, index) => (
              <div key={index} className={index > 6 ? "hidden rounded bg-paper sm:block" : "rounded bg-paper"} />
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-[1440px] items-start gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:px-8">
        <div className="hidden h-[480px] rounded-lg bg-rule-soft lg:block" />
        <div className="divide-y divide-rule rounded-lg border border-rule bg-white">
          {[1, 2, 3, 4].map((item) => (
            <div key={item} className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-5 px-5 py-5">
              <div className="h-16 rounded bg-paper" />
              <div className="space-y-3">
                <div className="h-4 w-40 rounded bg-paper" />
                <div className="h-6 w-full max-w-xl rounded bg-paper" />
                <div className="h-4 w-2/3 rounded bg-paper" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
