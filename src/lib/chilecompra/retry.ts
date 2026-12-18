export function canAttemptEnrichment(nextEnrichmentAt: string | null, now = new Date()): boolean {
  if (!nextEnrichmentAt) return true;
  const retryAt = new Date(nextEnrichmentAt).getTime();
  return Number.isNaN(retryAt) || retryAt <= now.getTime();
}

export function enrichmentRetryDelayHours(attempt: number): number {
  const safeAttempt = Math.max(1, Math.trunc(attempt));
  return Math.min(24, 2 ** (safeAttempt - 1));
}

export function nextEnrichmentRetryAt(attempt: number, now = new Date()): string {
  return new Date(now.getTime() + enrichmentRetryDelayHours(attempt) * 3_600_000).toISOString();
}
