import { importSchema, type AccountResponse } from "@/lib/account";
import { loadAccountState } from "@/lib/auth/account-state";
import { accountKey, authProviders, createAuthClient, currentUser, isSameOrigin, privateJson } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

/**
 * Al ingresar por primera vez desde un navegador, lo guardado ahí (seguidas con etapa y nota, y
 * descartes) se suma a la cuenta. Lo que ya está en la cuenta se respeta. Devuelve el estado final.
 */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ error: "Necesitas ingresar." }, { status: 401 });
  const parsed = importSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Solicitud inválida." }, { status: 400 });

  const { data, error } = await client.rpc("import_account_state", {
    p_follows: parsed.data.follows,
    p_dismissed: parsed.data.dismissed,
  });
  if (error) {
    const incidentId = reportDataError("account_import", error);
    return privateJson({ error: "No pudimos guardar lo de este navegador en tu cuenta.", incidentId }, { status: 503 });
  }
  const summary = (data ?? {}) as { follows_added?: number; follows_skipped?: number; dismissed_added?: number };
  try {
    const state = await loadAccountState(client);
    return privateJson({
      enabled: true,
      providers: await authProviders(),
      user: { email: user.email, key: accountKey(user.id) },
      ...state,
      imported: {
        followsAdded: summary.follows_added ?? 0,
        followsSkipped: summary.follows_skipped ?? 0,
        dismissedAdded: summary.dismissed_added ?? 0,
      },
    } satisfies AccountResponse);
  } catch (loadError) {
    const incidentId = reportDataError("account_state", loadError);
    return privateJson({ error: "No pudimos leer tu cuenta.", incidentId }, { status: 503 });
  }
}
