import { NextResponse } from "next/server";

import { reportDataError } from "@/lib/data";
import { syncStatusLive } from "@/lib/data/live";
import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase";
import { assessSyncHealth, healthHttpStatus } from "@/lib/sync-health";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Tiempo de espera agotado (${ms} ms)`)), ms)),
  ]);
}

/**
 * Salud pública (S-3): disponibilidad de la app, conexión a Supabase y frescura de los datos.
 * Devuelve sólo estados y fechas; nunca mensajes de error, conteos internos ni secretos.
 */
export async function GET() {
  const env = getEnv();
  const timestamp = new Date().toISOString();

  if (env.DEMO_MODE === "true") {
    return NextResponse.json({ status: "ok", dataMode: "demo", app: "ok", timestamp }, { headers: NO_STORE });
  }
  if (!hasPublicDatabaseConfig(env)) {
    return NextResponse.json(
      { status: "degraded", dataMode: "unconfigured", app: "ok", database: "unconfigured", timestamp },
      { status: 503, headers: NO_STORE },
    );
  }

  const client = createPublicClient();
  try {
    const sync = await withTimeout(syncStatusLive(client!), 5000);
    const health = assessSyncHealth(sync, new Date(), env.SYNC_STALE_AFTER_HOURS);
    const httpStatus = healthHttpStatus(health.state);
    return NextResponse.json(
      {
        status: httpStatus === 200 ? (health.state === "ok" ? "ok" : "degraded") : "stale",
        dataMode: "live",
        app: "ok",
        database: "ok",
        sync: {
          state: health.state,
          lastStatus: health.lastStatus,
          lastSuccessfulAt: sync.lastSuccessfulAt,
          lastAttemptAt: sync.lastAttemptAt,
          ageMinutes: health.ageMinutes,
          staleAfterMinutes: health.staleAfterMinutes,
        },
        timestamp,
      },
      { status: httpStatus, headers: NO_STORE },
    );
  } catch (error) {
    const incidentId = reportDataError("health", error);
    return NextResponse.json(
      { status: "down", dataMode: "live", app: "ok", database: "error", incidentId, timestamp },
      { status: 503, headers: NO_STORE },
    );
  }
}
