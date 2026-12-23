import type { Metadata } from "next";

import { AccountBenefits } from "@/components/account-benefits";
import { AppShell } from "@/components/app-shell";
import { SignInPanel } from "@/components/sign-in-panel";
import { safeReturnPath } from "@/lib/auth/server";

export const metadata: Metadata = {
  title: "Ingresar",
  description: "Ingresa para guardar tus licitaciones seguidas en tu cuenta y recibir avisos de sus cambios.",
  robots: { index: false, follow: false },
};

export default async function SignInPage({ searchParams }: PageProps<"/ingresar">) {
  const params = await searchParams;
  const error = typeof params.error === "string" ? params.error.slice(0, 30) : null;
  const back = safeReturnPath(typeof params.volver === "string" ? params.volver : null);
  return (
    <AppShell current="ingresar">
      <div className="border-b border-rule bg-white">
        <div className="mx-auto w-full max-w-[1440px] px-4 py-7 sm:px-6 lg:px-8">
          <h1 className="text-[34px] font-extrabold leading-[0.95] tracking-[-0.02em] text-ink [font-stretch:82%] sm:text-[44px]">
            Ingresa a LicitaFoco
          </h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-7 text-ink-2">
            Con tu cuenta, lo que sigues te acompaña en cualquier equipo y te avisamos cuando cambie su plazo o su estado.
          </p>
        </div>
      </div>
      <div className="mx-auto w-full max-w-[1440px] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,27rem)_minmax(0,1fr)] lg:gap-16 xl:gap-24">
          <div>
            <SignInPanel error={error} back={back} />
            <p className="mt-4 max-w-[27rem] text-sm leading-6 text-ink-2">
              Sólo guardamos tu correo. Al entrar, lo que sigues en este navegador pasa a tu cuenta, y puedes eliminarla cuando
              quieras.
            </p>
          </div>
          <AccountBenefits />
        </div>
      </div>
    </AppShell>
  );
}
