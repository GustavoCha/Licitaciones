import { dismissChangeSchema } from "@/lib/account";
import { isAccountLimitError } from "@/lib/auth/account-state";
import { createAuthClient, currentUser, isSameOrigin, privateJson } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

/** Descartar, recuperar o vaciar los descartes de la cuenta. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ error: "Necesitas ingresar." }, { status: 401 });
  const parsed = dismissChangeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Solicitud inválida." }, { status: 400 });

  const value = parsed.data;
  const { error } =
    "clear" in value
      ? await client.from("dismissals").delete().eq("user_id", user.id)
      : value.discarded
        ? await client
            .from("dismissals")
            .upsert({ external_code: value.code }, { onConflict: "user_id,external_code", ignoreDuplicates: true })
        : await client.from("dismissals").delete().eq("external_code", value.code);
  if (isAccountLimitError(error)) {
    return privateJson({ error: "Llegaste al máximo de 500 descartadas.", reason: "limit" }, { status: 409 });
  }
  if (error) {
    const incidentId = reportDataError("account_dismiss", error);
    return privateJson({ error: "No pudimos guardar el cambio.", incidentId }, { status: 503 });
  }
  return privateJson({ ok: true });
}
