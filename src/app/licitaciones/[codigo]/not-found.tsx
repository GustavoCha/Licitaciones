import { AppShell } from "@/components/app-shell";
import { MissingTenderHelp } from "@/components/missing-tender-help";

export default function TenderNotFound() {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
        <p className="font-mono text-sm text-slate-600">Error 404</p>
        <h1 className="mt-2 text-2xl font-bold text-slate-950">Licitación no disponible</h1>
        <MissingTenderHelp />
      </div>
    </AppShell>
  );
}
