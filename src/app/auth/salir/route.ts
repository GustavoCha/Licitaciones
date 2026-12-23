import { createAuthClient, isSameOrigin, privateJson } from "@/lib/auth/server";

/** Cierra la sesión en este navegador (borra las cookies de sesión). */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const client = await createAuthClient();
  if (client) await client.auth.signOut({ scope: "local" });
  return privateJson({ ok: true });
}
