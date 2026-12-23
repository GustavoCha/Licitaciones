import { cookies } from "next/headers";

import { magicLinkSchema } from "@/lib/account";
import { createAuthClient, isSameOrigin, privateJson, requestOrigin, RETURN_COOKIE, safeReturnPath } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

/**
 * Envía un enlace de ingreso al correo indicado (Supabase Auth). La respuesta es la misma exista
 * o no la cuenta: crea la cuenta al confirmar el enlace.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const raw = (await request.json().catch(() => null)) as { email?: unknown; volver?: unknown } | null;
  const parsed = magicLinkSchema.safeParse(raw);
  if (!parsed.success) return privateJson({ error: "Escribe un correo válido.", reason: "email" }, { status: 400 });
  const client = await createAuthClient();
  if (!client) return privateJson({ error: "El ingreso no está disponible en este momento." }, { status: 503 });

  const origin = requestOrigin(request);
  const { error } = await client.auth.signInWithOtp({
    email: parsed.data.email,
    options: { emailRedirectTo: `${origin}/auth/confirmar`, shouldCreateUser: true },
  });
  if (error) {
    if (error.status === 429) {
      return privateJson(
        { error: "Pediste varios enlaces seguidos. Espera unos minutos y vuelve a intentarlo.", reason: "rate" },
        { status: 429 },
      );
    }
    const incidentId = reportDataError("auth_magic_link", error);
    return privateJson({ error: "No pudimos enviar el enlace. Inténtalo de nuevo más tarde.", incidentId }, { status: 502 });
  }
  (await cookies()).set(RETURN_COOKIE, safeReturnPath(typeof raw?.volver === "string" ? raw.volver : null), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 3600,
  });
  return privateJson({ ok: true });
}
