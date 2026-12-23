import { NextResponse } from "next/server";

import { createAuthClient, requestOrigin, RETURN_COOKIE, safeReturnPath } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

/**
 * Inicia el ingreso con Google (flujo PKCE): Supabase entrega la URL de Google y el verificador
 * queda en una cookie `httpOnly`. Se llega aquí con un enlace, no con un formulario, porque la
 * política de seguridad (`form-action 'self'`) no permite que un formulario termine en otro sitio.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = requestOrigin(request);
  const client = await createAuthClient();
  if (!client) return NextResponse.redirect(new URL("/ingresar?error=no-disponible", origin), 303);
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/auth/confirmar`, skipBrowserRedirect: true },
  });
  if (error || !data?.url) {
    reportDataError("auth_google", error ?? new Error("Supabase no entregó la URL de Google."));
    return NextResponse.redirect(new URL("/ingresar?error=google", origin), 303);
  }
  const response = NextResponse.redirect(data.url, 303);
  response.cookies.set(RETURN_COOKIE, safeReturnPath(url.searchParams.get("volver")), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
