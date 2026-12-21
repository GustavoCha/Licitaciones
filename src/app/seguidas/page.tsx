import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { FollowedList } from "@/components/followed-list";
import { SourceFooter } from "@/components/source-footer";

export const metadata: Metadata = {
  title: "Licitaciones seguidas",
  description: "Las licitaciones que sigues en este navegador, ordenadas por cierre.",
  robots: { index: false, follow: true },
};

export default function FollowedPage() {
  return (
    <AppShell current="seguidas">
      <div className="mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
        <h1 className="text-2xl font-bold tracking-[-0.025em] text-slate-950">Licitaciones seguidas</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          Se guardan sólo en este navegador. Si borras los datos del sitio o cambias de equipo, la lista no se conserva.
        </p>
        <div className="mt-6">
          <FollowedList />
        </div>
        <SourceFooter />
      </div>
    </AppShell>
  );
}
