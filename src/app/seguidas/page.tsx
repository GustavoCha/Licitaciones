import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { FollowedList } from "@/components/followed-list";

export const metadata: Metadata = {
  title: "Licitaciones seguidas",
  description: "Las licitaciones que sigues en este navegador, por etapa de postulación y fecha de cierre.",
  robots: { index: false, follow: true },
};

export default function FollowedPage() {
  return (
    <AppShell current="seguidas">
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
          <h1 className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">
            Licitaciones seguidas
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink-2">
            Ordénalas por etapa, anota lo pendiente y lleva sus plazos a tu calendario. Todo se guarda sólo en este navegador: si
            borras los datos del sitio o cambias de equipo, la lista no se conserva.
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        <FollowedList />
      </div>
    </AppShell>
  );
}
