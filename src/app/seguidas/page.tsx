import type { Metadata } from "next";

import { AppShell } from "@/components/app-shell";
import { FollowedIntro, FollowedList } from "@/components/followed-list";

export const metadata: Metadata = {
  title: "Licitaciones seguidas",
  description: "Las licitaciones que sigues, por etapa de postulación y fecha de cierre.",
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
          <FollowedIntro />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
        <FollowedList />
      </div>
    </AppShell>
  );
}
