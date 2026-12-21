import type { SyncStatus } from "@/lib/types";

export const SYNC_WARNING_AFTER_HOURS = 12;

export function shouldShowSyncWarning(
  sync: Pick<SyncStatus, "status" | "lastSuccessfulAt">,
  now = new Date(),
): boolean {
  if (sync.status !== "failed") return false;
  if (!sync.lastSuccessfulAt) return true;
  const lastSuccessfulAt = new Date(sync.lastSuccessfulAt).getTime();
  if (Number.isNaN(lastSuccessfulAt)) return true;
  return now.getTime() - lastSuccessfulAt >= SYNC_WARNING_AFTER_HOURS * 3_600_000;
}
