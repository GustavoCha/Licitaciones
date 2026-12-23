import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { NotificationsList } from "@/components/notifications-list";

export const metadata: Metadata = {
  title: "Avisos",
  description: "Cambios de plazo y de estado, y cierres próximos, de las licitaciones y compras ágiles que sigues.",
  robots: { index: false, follow: false },
};

export default function NotificationsPage() {
  return (
    <AppShell current="avisos">
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
          <h1 className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">
            Avisos
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink-2">
            Cambios en lo que sigues: plazos ampliados, cambios de estado y cierres en menos de 48 horas. Se revisan con cada
            actualización de datos, más o menos cada hora.
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <NotificationsList />
        </div>
      </div>
    </AppShell>
  );
}
