"use client";

import { Mail, MailCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { useAccount } from "@/lib/account-client";
import { cn } from "@/lib/utils";

const ERRORS: Record<string, string> = {
  cancelado: "El ingreso se canceló antes de terminar. Puedes intentarlo de nuevo.",
  enlace: "El enlace venció, ya se usó o se abrió en otro navegador. Pide uno nuevo y ábrelo en este mismo navegador.",
  google: "No pudimos iniciar el ingreso con Google. Intenta de nuevo en unos minutos.",
  "no-disponible": "El ingreso no está disponible en este momento.",
};

// Sólo para avisar antes de enviar; la validación que vale es la del servidor.
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Sent =
  | { status: "idle" }
  | { status: "sending" }
  | { status: "sent"; email: string }
  | { status: "error"; message: string; field: boolean };

/** Hoja con borde fino donde vive el ingreso; mantiene su alto entre estados para que nada salte. */
function Sheet({ children }: { children: ReactNode }) {
  return <div className="min-h-56 rounded-lg border border-rule bg-white p-5 sm:p-6">{children}</div>;
}

const PRIMARY = "bg-stamp text-white hover:bg-stamp-strong";
const SECONDARY = "border border-rule bg-white text-ink hover:border-ink-3";

function EmailForm({ back, primary, onSubmit }: { back: string; primary: boolean; onSubmit: () => void }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<Sent>({ status: "idle" });
  const input = useRef<HTMLInputElement>(null);
  const done = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sent.status === "sent") done.current?.focus();
    if (sent.status === "error" && sent.field) input.current?.focus();
  }, [sent]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSubmit();
    const value = email.trim();
    if (!value) return setSent({ status: "error", message: "Escribe tu correo.", field: true });
    if (!EMAIL_SHAPE.test(value)) {
      return setSent({ status: "error", message: "Revisa el correo: debe verse como nombre@empresa.cl.", field: true });
    }
    setSent({ status: "sending" });
    try {
      const response = await fetch("/api/auth/enlace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: value, volver: back }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; reason?: string };
      if (response.ok) setSent({ status: "sent", email: value.toLowerCase() });
      else {
        setSent({
          status: "error",
          message: data.error ?? "No pudimos enviar el enlace. Inténtalo de nuevo más tarde.",
          field: data.reason === "email",
        });
      }
    } catch {
      setSent({ status: "error", message: "No pudimos conectarnos. Revisa tu conexión e inténtalo de nuevo.", field: false });
    }
  }

  if (sent.status === "sent") {
    return (
      <div role="status">
        <MailCheck className="size-7 text-open" aria-hidden="true" />
        <h2 ref={done} tabIndex={-1} className="cond mt-3 text-[26px] font-extrabold leading-tight text-ink">
          Revisa tu correo
        </h2>
        <p className="mt-2 text-[15px] leading-7 text-ink">
          Enviamos el enlace a <strong className="break-all font-semibold">{sent.email}</strong>. Ábrelo en este mismo navegador;
          vence en una hora.
        </p>
        <div className="mt-5 border-t border-rule-soft pt-4">
          <p className="text-sm leading-6 text-ink-2">¿No llegó en unos minutos? Revisa la carpeta de spam.</p>
          <button
            type="button"
            onClick={() => setSent({ status: "idle" })}
            className={cn("mt-3 inline-flex min-h-11 items-center rounded-md px-4 text-sm font-semibold", SECONDARY)}
          >
            Usar otro correo
          </button>
        </div>
      </div>
    );
  }

  const fieldError = sent.status === "error" && sent.field;
  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="correo" className="block text-sm font-semibold text-ink">
        Tu correo
      </label>
      <input
        ref={input}
        id="correo"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        maxLength={254}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          if (sent.status === "error") setSent({ status: "idle" });
        }}
        placeholder="nombre@empresa.cl"
        aria-describedby={sent.status === "error" ? "correo-error correo-ayuda" : "correo-ayuda"}
        aria-invalid={fieldError || undefined}
        className={cn(
          "mt-1.5 h-12 w-full rounded-md border bg-white px-3 text-base text-ink placeholder:text-ink-3",
          fieldError ? "border-due hover:border-due focus-visible:border-due" : "border-rule hover:border-ink-3 focus-visible:border-stamp",
        )}
      />
      {sent.status === "error" && (
        <p id="correo-error" role="alert" className="mt-2 text-sm leading-6 text-due">
          {sent.message}
        </p>
      )}
      <p id="correo-ayuda" className="mt-2 text-sm leading-6 text-ink-2">
        Te llega un enlace que abre tu sesión. No necesitas contraseña.
      </p>
      <button
        type="submit"
        disabled={sent.status === "sending"}
        className={cn(
          "mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md px-5 text-base font-semibold disabled:cursor-progress disabled:opacity-70",
          primary ? PRIMARY : SECONDARY,
        )}
      >
        <Mail className="size-[18px]" aria-hidden="true" />
        {sent.status === "sending" ? "Enviando el enlace…" : "Enviarme el enlace"}
      </button>
    </form>
  );
}

/** Ingreso con Google o con un enlace al correo, según lo que esté habilitado en Supabase Auth. */
export function SignInPanel({ error, back }: { error: string | null; back: string }) {
  const account = useAccount();
  // El error que trae la URL es de un intento anterior: se oculta al pedir un enlace nuevo.
  const [staleError, setStaleError] = useState(false);
  const errorText = error && !staleError ? (ERRORS[error] ?? ERRORS.enlace) : null;

  if (account.status === "loading") {
    return (
      <Sheet>
        <p role="status" className="text-sm text-ink-2">
          Cargando…
        </p>
      </Sheet>
    );
  }
  if (account.status === "signed") {
    return (
      <Sheet>
        <h2 className="cond text-[26px] font-extrabold leading-tight text-ink">Ya ingresaste</h2>
        {account.email && <p className="mt-2 break-all text-[15px] leading-7 text-ink-2">Con {account.email}.</p>}
        <div className="mt-5 flex flex-wrap gap-2">
          <Link href="/seguidas" className={cn("inline-flex min-h-11 items-center rounded-md px-4 text-sm font-semibold", PRIMARY)}>
            Ir a tus seguidas
          </Link>
          <Link href="/avisos" className={cn("inline-flex min-h-11 items-center rounded-md px-4 text-sm font-semibold", SECONDARY)}>
            Ver tus avisos
          </Link>
        </div>
      </Sheet>
    );
  }
  const providers = account.status === "anon" ? account.providers : { google: false, email: false };
  if (!providers.google && !providers.email) {
    return (
      <Sheet>
        <p role="alert" className="text-[15px] leading-7 text-ink">
          El ingreso no está disponible en este momento. Tus seguidas siguen guardadas en este navegador.
        </p>
      </Sheet>
    );
  }
  return (
    <Sheet>
      {errorText && (
        <p role="alert" className="mb-5 rounded-md border border-due/30 bg-due-tint p-4 text-sm leading-6 text-ink">
          {errorText}
        </p>
      )}
      {providers.google && (
        <a
          href={`/auth/google?volver=${encodeURIComponent(back)}`}
          className={cn("inline-flex min-h-12 w-full items-center justify-center rounded-md px-5 text-base font-semibold", PRIMARY)}
        >
          Continuar con Google
        </a>
      )}
      {providers.google && providers.email && (
        <p className="my-5 flex items-center gap-3 text-xs text-ink-3">
          <span className="h-px flex-1 bg-rule" aria-hidden="true" />o con un enlace a tu correo
          <span className="h-px flex-1 bg-rule" aria-hidden="true" />
        </p>
      )}
      {providers.email && <EmailForm back={back} primary={!providers.google} onSubmit={() => setStaleError(true)} />}
    </Sheet>
  );
}
