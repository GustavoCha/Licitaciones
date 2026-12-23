import { followChangeSchema, followUpdateSchema } from "@/lib/account";
import { isAccountLimitError } from "@/lib/auth/account-state";
import { createAuthClient, currentUser, isSameOrigin, privateJson } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

async function session(request: Request) {
  if (!isSameOrigin(request)) return { response: privateJson({ error: "Origen no permitido." }, { status: 403 }) };
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return { response: privateJson({ error: "Necesitas ingresar." }, { status: 401 }) };
  return { client };
}

async function body(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** Seguir o dejar de seguir. */
export async function POST(request: Request) {
  const { client, response } = await session(request);
  if (!client) return response;
  const parsed = followChangeSchema.safeParse(await body(request));
  if (!parsed.success) return privateJson({ error: "Solicitud inválida." }, { status: 400 });
  const { code, following } = parsed.data;
  const { error } = following
    ? await client.from("follows").upsert({ external_code: code }, { onConflict: "user_id,external_code", ignoreDuplicates: true })
    : await client.from("follows").delete().eq("external_code", code);
  if (isAccountLimitError(error)) {
    return privateJson({ error: "Llegaste al máximo de 100 seguidas.", reason: "limit" }, { status: 409 });
  }
  if (error) {
    const incidentId = reportDataError("account_follow", error);
    return privateJson({ error: "No pudimos guardar el cambio.", incidentId }, { status: 503 });
  }
  return privateJson({ ok: true });
}

/** Cambiar la etapa o la nota de una seguida. */
export async function PATCH(request: Request) {
  const { client, response } = await session(request);
  if (!client) return response;
  const parsed = followUpdateSchema.safeParse(await body(request));
  if (!parsed.success) return privateJson({ error: "Solicitud inválida." }, { status: 400 });
  const { code, stage, note } = parsed.data;
  const values: { stage?: string; note?: string | null } = {};
  if (stage !== undefined) values.stage = stage;
  if (note !== undefined) values.note = note.trim() ? note : null;
  const { data, error } = await client.from("follows").update(values).eq("external_code", code).select("external_code");
  if (error) {
    const incidentId = reportDataError("account_follow_update", error);
    return privateJson({ error: "No pudimos guardar el cambio.", incidentId }, { status: 503 });
  }
  if (!data?.length) return privateJson({ error: "No sigues esa licitación." }, { status: 404 });
  return privateJson({ ok: true });
}
