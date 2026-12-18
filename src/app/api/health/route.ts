import { NextResponse } from "next/server";

import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";

export function GET() {
  const env = getEnv();
  const configured = env.DEMO_MODE === "true" || hasPublicDatabaseConfig(env);
  return NextResponse.json(
    {
      status: configured ? "ok" : "degraded",
      dataMode: env.DEMO_MODE === "true" ? "demo" : configured ? "live" : "unconfigured",
      timestamp: new Date().toISOString(),
    },
    { status: configured ? 200 : 503 },
  );
}
