import type { Metadata } from "next";

import { AccountIdentity, AccountPanel } from "@/components/account-panel";
import { AppShell } from "@/components/app-shell";

export const metadata: Metadata = {
  title: "Tu cuenta",
  description: "Qué guarda tu cuenta de LicitaFoco, cerrar sesión y eliminar la cuenta.",
  robots: { index: false, follow: false },
};

export default function AccountPage() {
  return (
    <AppShell current="cuenta">
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
          <h1 className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">
            Tu cuenta
          </h1>
          <AccountIdentity />
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <AccountPanel />
      </div>
    </AppShell>
  );
}
