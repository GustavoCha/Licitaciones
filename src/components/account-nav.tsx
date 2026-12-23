"use client";

import { LogIn, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

import { NotificationsBell } from "@/components/notifications-bell";
import { dismissAccountNotice, loadAccount, useAccount, useAccountNotice } from "@/lib/account-client";
import { cn } from "@/lib/utils";

const ICON_LINK =
  "relative inline-flex size-11 items-center justify-center rounded-md text-ink-2 hover:bg-paper hover:text-ink";

/**
 * Acceso a la cuenta en la barra superior. Mientras carga, o si las cuentas no están disponibles
 * (modo demo), no muestra nada. Carga el estado de la cuenta una vez por página.
 */
export function AccountNav({ current }: { current?: string }) {
  const account = useAccount();
  useEffect(() => {
    void loadAccount();
  }, []);

  if (account.status === "anon") {
    return (
      <Link
        href="/ingresar"
        aria-current={current === "ingresar" ? "page" : undefined}
        className={cn(
          "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm font-semibold text-stamp hover:bg-stamp-tint sm:px-3",
          current === "ingresar" && "bg-stamp-tint",
        )}
      >
        <LogIn className="size-4" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">Ingresar</span>
      </Link>
    );
  }
  if (account.status !== "signed") return null;
  return (
    <div className="flex shrink-0 items-center">
      <NotificationsBell unread={account.unread} iconClass={ICON_LINK} active={current === "avisos"} />
      <Link
        href="/cuenta"
        aria-current={current === "cuenta" ? "page" : undefined}
        className={cn(ICON_LINK, current === "cuenta" && "text-ink")}
        title={account.email ? `Tu cuenta (${account.email})` : "Tu cuenta"}
      >
        <UserRound className="size-5" aria-hidden="true" />
        <span className="sr-only">Tu cuenta</span>
      </Link>
    </div>
  );
}

/** Mensajes de la cuenta (importación, errores al guardar), bajo la barra superior. */
export function AccountNotice() {
  const notice = useAccountNotice();
  if (!notice) return null;
  return (
    <div className="border-b border-rule bg-stamp-tint">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-1 sm:px-6 lg:px-8">
        <p role="status" className="py-2 text-sm text-ink">
          {notice}
        </p>
        <button
          type="button"
          onClick={dismissAccountNotice}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink-2 hover:bg-white hover:text-ink"
        >
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Cerrar mensaje</span>
        </button>
      </div>
    </div>
  );
}

/**
 * "en tu cuenta" o "sólo en este navegador", según haya sesión. `canSignIn` es falso mientras
 * carga o si las cuentas están apagadas, para no ofrecer un ingreso que no puede completarse.
 */
export function useSavedWhere(): { signed: boolean; canSignIn: boolean; text: string } {
  const account = useAccount();
  const signed = account.status === "signed";
  return { signed, canSignIn: account.status === "anon", text: signed ? "en tu cuenta" : "sólo en este navegador" };
}
