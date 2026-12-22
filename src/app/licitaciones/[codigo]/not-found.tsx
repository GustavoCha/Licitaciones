import { AppShell } from "@/components/app-shell";
import { MissingTenderHelp } from "@/components/missing-tender-help";

export default function TenderNotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-14 sm:px-6">
        <p className="num text-sm font-semibold text-ink-2">Error 404</p>
        <h1 className="mt-2 text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">Licitación no disponible</h1>
        <MissingTenderHelp />
      </div>
    </AppShell>
  );
}
