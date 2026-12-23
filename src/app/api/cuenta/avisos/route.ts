import { markReadSchema, NOTIFICATION_KINDS, type AccountNotification } from "@/lib/account";
import { createAuthClient, currentUser, isSameOrigin, privateJson } from "@/lib/auth/server";
import { reportDataError } from "@/lib/data";

const LIMIT = 100;

/** Los 100 avisos más recientes de la persona con sesión. */
export async function GET() {
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ error: "Necesitas ingresar." }, { status: 401 });
  const { data, error } = await client
    .from("notifications")
    .select("id, external_code, title, mechanism, kind, old_value, new_value, created_at, read_at")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(LIMIT);
  if (error) {
    const incidentId = reportDataError("account_notifications", error);
    return privateJson({ error: "No pudimos cargar tus avisos.", incidentId }, { status: 503 });
  }
  const items: AccountNotification[] = (data ?? [])
    .filter((row) => NOTIFICATION_KINDS.includes(row.kind))
    .map((row) => ({
      id: Number(row.id),
      externalCode: String(row.external_code),
      title: row.title ?? null,
      mechanism: row.mechanism === "compra_agil" || row.mechanism === "licitacion" ? row.mechanism : null,
      kind: row.kind,
      oldValue: row.old_value ?? null,
      newValue: row.new_value ?? null,
      createdAt: String(row.created_at),
      readAt: row.read_at ?? null,
    }));
  return privateJson({ items });
}

/** Marca avisos como leídos: todos o una lista de ids. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return privateJson({ error: "Origen no permitido." }, { status: 403 });
  const client = await createAuthClient();
  const user = client ? await currentUser(client) : null;
  if (!client || !user) return privateJson({ error: "Necesitas ingresar." }, { status: 401 });
  const parsed = markReadSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return privateJson({ error: "Solicitud inválida." }, { status: 400 });
  let query = client.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if ("ids" in parsed.data) query = query.in("id", parsed.data.ids);
  const { error } = await query;
  if (error) {
    const incidentId = reportDataError("account_notifications_read", error);
    return privateJson({ error: "No pudimos marcar tus avisos.", incidentId }, { status: 503 });
  }
  return privateJson({ ok: true });
}
