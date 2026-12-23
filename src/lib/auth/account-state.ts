import type { SupabaseClient } from "@supabase/supabase-js";

import { ACCOUNT_DISMISS_LIMIT, ACCOUNT_FOLLOW_LIMIT, STAGE_VALUES, type FollowState } from "@/lib/account";

/** Seguidas, descartes y avisos sin leer de la persona con sesión (RLS filtra por dueño). */
export async function loadAccountState(
  client: SupabaseClient,
): Promise<{ follows: FollowState[]; dismissed: string[]; unread: number }> {
  const [follows, dismissed, unread] = await Promise.all([
    client
      .from("follows")
      .select("external_code, stage, note")
      .order("created_at", { ascending: false })
      .limit(ACCOUNT_FOLLOW_LIMIT),
    client
      .from("dismissals")
      .select("external_code")
      .order("created_at", { ascending: false })
      .limit(ACCOUNT_DISMISS_LIMIT),
    client.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
  ]);
  const error = follows.error ?? dismissed.error ?? unread.error;
  if (error) throw new Error(`No se pudo leer la cuenta: ${error.message}`);
  return {
    follows: (follows.data ?? []).map((row) => ({
      code: String(row.external_code),
      stage: STAGE_VALUES.includes(row.stage) ? row.stage : "revisar",
      note: typeof row.note === "string" && row.note ? row.note : null,
    })),
    dismissed: (dismissed.data ?? []).map((row) => String(row.external_code)),
    unread: unread.count ?? 0,
  };
}

/** El máximo por cuenta llega desde el disparador de Postgres con este código. */
export function isAccountLimitError(error: { code?: string; hint?: string | null; message?: string } | null): boolean {
  return Boolean(error && (error.hint === "account_limit" || (error.code === "P0001" && /máximo/i.test(error.message ?? ""))));
}
