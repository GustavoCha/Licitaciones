import type { AccountResponse } from "@/lib/account";
import { loadAccountState } from "@/lib/auth/account-state";
import {
  accountKey,
  accountsEnabled,
  authProviders,
  createAuthClient,
  currentUser,
  isSameOrigin,
  privateJson,
} from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

/** Estado de la cuenta: si hay sesión, sus seguidas, descartes y avisos sin leer. */
export async function GET() {
  if (!accountsEnabled()) return privateJson({ enabled: false } satisfies AccountResponse);
  const client = await createAuthClient();
  const providers = await authProviders();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ enabled: true, providers, user: null } satisfies AccountResponse);
  try {
    const state = await loadAccountState(client);
    return privateJson({
      enabled: true,
      providers,
      user: { email: user.email, key: accountKey(user.id) },
      ...state,
    } satisfies AccountResponse);
  } catch (error) {
    const incidentId = reportDataError("account_state", error);
    return privateJson({ error: "No pudimos leer tu cuenta.", incidentId }, { status: 503 });
  }
}

/** Elimina la cuenta y, en cascada, sus seguidas, descartes y avisos. */
export async function DELETE(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ error: "Necesitas ingresar." }, { status: 401 });
  const { error } = await client.rpc("delete_my_account");
  if (error) {
    const incidentId = reportDataError("account_delete", error);
    return privateJson({ error: "No pudimos eliminar tu cuenta.", incidentId }, { status: 503 });
  }
  await client.auth.signOut({ scope: "local" });
  return privateJson({ ok: true });
}
