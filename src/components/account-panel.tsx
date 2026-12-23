"use client";

import { LogOut, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { ACCOUNT_DISMISS_LIMIT, ACCOUNT_FOLLOW_LIMIT } from "@/lib/account";
import { deleteAccount, signOut, useAccount } from "@/lib/account-client";
import { STAGES, useDiscarded, useFollowed, useStages, type Stage } from "@/lib/browser-store";
import { cn } from "@/lib/utils";

type Busy = "idle" | "signing-out" | "confirm-delete" | "deleting";

const PRIMARY = "bg-stamp text-white hover:bg-stamp-strong";
const SECONDARY = "border border-rule bg-white text-ink hover:border-ink-3";
const BUTTON = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold disabled:opacity-50";
const INLINE_LINK = "text-stamp underline decoration-2 underline-offset-[0.18em] hover:text-stamp-strong";

const STAGE_PHRASE: Record<Stage, string> = {
  revisar: "por revisar",
  preparando: "preparando oferta",
  enviada: "con oferta enviada",
};

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function joinEs(parts: string[]) {
  return parts.length <= 1 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} y ${parts.at(-1)}`;
}

/** "Ingresaste como …" bajo el título; reserva su alto para que el título no salte al cargar. */
export function AccountIdentity() {
  const account = useAccount();
  return (
    <p className="mt-2 min-h-7 text-[15px] leading-7 text-ink-2">
      {account.status === "signed" && account.email ? (
        <>
          Ingresaste como <strong className="break-all font-semibold text-ink">{account.email}</strong>.
        </>
      ) : null}
    </p>
  );
}

/** La cuenta en una frase: cuántas sigue, en qué etapa, y cuántos avisos esperan. */
function Summary({ followed, unread }: { followed: string[]; unread: number }) {
  const stages = useStages();
  const counts = STAGES.map((stage) => [stage, followed.filter((code) => (stages[code] ?? "revisar") === stage).length] as const).filter(
    ([, count]) => count > 0,
  );
  const total = followed.length;
  const [only] = counts;
  const breakdown =
    counts.length === 1 && only
      ? ` ${STAGE_PHRASE[only[0]]}`
      : `: ${joinEs(counts.map(([stage, count]) => `${count} ${STAGE_PHRASE[stage]}`))}`;

  return (
    <section aria-labelledby="cuenta-resumen">
      <h2 id="cuenta-resumen" className="sr-only">
        Resumen
      </h2>
      <p className="balance cond max-w-[30ch] text-[28px] font-bold leading-[1.15] tracking-[-0.01em] text-ink sm:text-[34px]">
        {total === 0 ? (
          "Todavía no sigues licitaciones."
        ) : (
          <>
            Sigues{" "}
            <Link href="/seguidas" className={INLINE_LINK}>
              {plural(total, "licitación", "licitaciones")}
            </Link>
            {breakdown}.
          </>
        )}{" "}
        {unread === 0 ? (
          "No tienes avisos sin leer."
        ) : (
          <>
            Tienes{" "}
            <Link href="/avisos" className={INLINE_LINK}>
              {plural(unread, "aviso sin leer", "avisos sin leer")}
            </Link>
            .
          </>
        )}
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        {total === 0 ? (
          <Link href="/" className={cn(BUTTON, PRIMARY)}>
            Explorar licitaciones
          </Link>
        ) : (
          <Link href="/seguidas" className={cn(BUTTON, PRIMARY)}>
            Ir a tus seguidas
          </Link>
        )}
        <Link href="/avisos" className={cn(BUTTON, SECONDARY)}>
          Ver tus avisos
        </Link>
      </div>
    </section>
  );
}

function StoredRow({ label, detail, usage }: { label: string; detail: string; usage?: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 px-4 py-3.5">
      <dt className="text-sm font-semibold text-ink">{label}</dt>
      <dd className="col-start-1 mt-0.5 text-sm leading-6 text-ink-2">{detail}</dd>
      {usage && (
        <dd className="num col-start-2 row-start-1 text-sm text-ink">
          <span className="sr-only">Usadas: </span>
          {usage}
        </dd>
      )}
    </div>
  );
}

/** Qué guarda la cuenta, por cuánto tiempo y cuánto del límite se usa. */
function Stored({ followed, discarded }: { followed: number; discarded: number }) {
  return (
    <section aria-labelledby="cuenta-guardamos" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
      <h2 id="cuenta-guardamos" className="text-lg font-semibold text-ink">
        Qué guardamos
      </h2>
      <dl className="mt-3 divide-y divide-rule-soft rounded-lg border border-rule bg-white">
        <StoredRow label="Tu correo" detail="Para ingresar. Mientras tengas la cuenta." />
        <StoredRow
          label="Seguidas, etapas y notas"
          detail="Mientras las sigas."
          usage={`${followed} de ${ACCOUNT_FOLLOW_LIMIT}`}
        />
        <StoredRow label="Descartes" detail="Hasta que los vuelvas a mostrar." usage={`${discarded} de ${ACCOUNT_DISMISS_LIMIT}`} />
        <StoredRow label="Avisos" detail="Los de los últimos 120 días." />
      </dl>
      <p className="mt-3 text-sm leading-6 text-ink-2">No guardamos nada más y no lo compartimos con nadie.</p>
    </section>
  );
}

function SettingRow({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5">
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
        <p className="mt-0.5 max-w-[52ch] text-sm leading-6 text-ink-2">{text}</p>
      </div>
      {children}
    </div>
  );
}

/** Resumen de la cuenta, qué se guarda, cerrar sesión y eliminar la cuenta. */
export function AccountPanel() {
  const router = useRouter();
  const account = useAccount();
  const followed = useFollowed();
  const discarded = useDiscarded().length;
  const [busy, setBusy] = useState<Busy>("idle");
  const [error, setError] = useState<string | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (busy === "confirm-delete") cancel.current?.focus();
  }, [busy]);

  if (account.status === "loading") return <p className="text-sm text-ink-2" role="status">Cargando…</p>;
  if (account.status === "disabled" || account.status === "error") {
    return (
      <p role="alert" className="max-w-xl rounded-lg border border-rule bg-white p-5 text-[15px] leading-7 text-ink">
        Las cuentas no están disponibles en este momento. Tus seguidas siguen guardadas en este navegador.
      </p>
    );
  }
  if (account.status !== "signed") {
    return (
      <div className="max-w-xl rounded-lg border border-rule bg-white p-5 sm:p-6">
        <h2 className="cond text-[26px] font-extrabold leading-tight text-ink">No has ingresado en este navegador</h2>
        <p className="mt-2 text-[15px] leading-7 text-ink-2">
          Ingresa para guardar lo que sigues en tu cuenta y recibir avisos cuando cambie su plazo o su estado.
        </p>
        <Link href="/ingresar?volver=/cuenta" className={cn(BUTTON, PRIMARY, "mt-5")}>
          Ingresar
        </Link>
      </div>
    );
  }

  async function onSignOut() {
    setBusy("signing-out");
    setError(null);
    if (await signOut()) router.push("/");
    else {
      setBusy("idle");
      setError("No pudimos cerrar la sesión. Inténtalo de nuevo.");
    }
  }

  async function onDelete() {
    setBusy("deleting");
    setError(null);
    if (await deleteAccount()) router.push("/");
    else {
      setBusy("confirm-delete");
      setError("No pudimos eliminar tu cuenta. Inténtalo de nuevo en unos minutos.");
    }
  }

  const confirming = busy === "confirm-delete" || busy === "deleting";
  const loses = [
    followed.length ? plural(followed.length, "seguida con su etapa y nota", "seguidas con sus etapas y notas") : null,
    discarded ? plural(discarded, "descarte", "descartes") : null,
    "todos tus avisos",
  ].filter((part): part is string => part !== null);

  return (
    <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)] xl:gap-x-24">
      <Summary followed={followed} unread={account.unread} />
      <Stored followed={followed.length} discarded={discarded} />

      <section aria-labelledby="cuenta-sesion" className="lg:col-start-1 lg:row-start-2">
        <h2 id="cuenta-sesion" className="text-lg font-semibold text-ink">
          Sesión y cuenta
        </h2>
        {error && (
          <p role="alert" className="mt-3 rounded-md border border-due/30 bg-due-tint p-3 text-sm text-ink">
            {error}
          </p>
        )}
        <div className="mt-3 divide-y divide-rule-soft rounded-lg border border-rule bg-white">
          <SettingRow title="Cerrar sesión" text="Tus seguidas se borran de este navegador y quedan guardadas en tu cuenta.">
            <button type="button" onClick={onSignOut} disabled={busy !== "idle"} className={cn(BUTTON, SECONDARY)}>
              <LogOut className="size-4" aria-hidden="true" />
              {busy === "signing-out" ? "Cerrando sesión…" : "Cerrar sesión"}
            </button>
          </SettingRow>
          <SettingRow title="Eliminar la cuenta" text="Se borran tu correo y todo lo que guardaste. No se puede deshacer.">
            {!confirming && (
              <button
                type="button"
                onClick={() => setBusy("confirm-delete")}
                disabled={busy !== "idle"}
                className={cn(BUTTON, "border border-due/40 bg-white text-due hover:border-due")}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Eliminar mi cuenta
              </button>
            )}
          </SettingRow>
          {confirming && (
            <div role="group" aria-labelledby="cuenta-confirmar" className="bg-due-tint px-4 py-4 sm:px-5">
              <p id="cuenta-confirmar" className="text-[15px] font-semibold text-ink">
                ¿Eliminar tu cuenta?
              </p>
              <p className="mt-0.5 text-sm leading-6 text-ink">
                Se borrarán tu correo, {joinEs(loses)}. Lo que sigues en este navegador también se borra.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={busy === "deleting"}
                  className={cn(BUTTON, "bg-due text-white hover:bg-due/90")}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  {busy === "deleting" ? "Eliminando…" : "Sí, eliminar mi cuenta"}
                </button>
                <button
                  ref={cancel}
                  type="button"
                  onClick={() => setBusy("idle")}
                  disabled={busy === "deleting"}
                  className={cn(BUTTON, SECONDARY)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
