import type { EmailOtpType } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { createAuthClient, requestOrigin, RETURN_COOKIE, safeReturnPath } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

const OTP_TYPES: EmailOtpType[] = ["email", "magiclink", "signup"];

/**
 * Vuelta del ingreso. Acepta las dos formas que entrega Supabase:
 * - `code` (PKCE): Google o el enlace por correo con la plantilla por defecto. Requiere abrirlo en
 *   el mismo navegador donde se pidió, porque el verificador vive en una cookie.
 * - `token_hash` + `type`: el enlace por correo con la plantilla propia; funciona en cualquier
 *   navegador.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = requestOrigin(request);
  const store = await cookies();
  const back = safeReturnPath(store.get(RETURN_COOKIE)?.value);
  const fail = (reason: string) => {
    const response = NextResponse.redirect(new URL(`/ingresar?error=${reason}`, origin), 303);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  };

  if (url.searchParams.get("error")) return fail("cancelado");
  const client = await createAuthClient();
  if (!client) return fail("no-disponible");

  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type") as EmailOtpType | null;
  let error: unknown = null;
  if (code) {
    ({ error } = await client.auth.exchangeCodeForSession(code));
  } else if (tokenHash && type && OTP_TYPES.includes(type)) {
    ({ error } = await client.auth.verifyOtp({ token_hash: tokenHash, type }));
  } else {
    return fail("enlace");
  }
  if (error) {
    reportDataError("auth_confirm", error);
    return fail("enlace");
  }

  store.delete(RETURN_COOKIE);
  const response = NextResponse.redirect(new URL(back, origin), 303);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
