import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import { getEnv, hasPublicDatabaseConfig } from "@/lib/env";

export function createPublicClient(): SupabaseClient | null {
  const env = getEnv();
  if (!hasPublicDatabaseConfig(env)) return null;
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL!, env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "x-client-info": "licitafoco-web" } },
  });
}

export function createServiceClient(): SupabaseClient {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Falta la configuración de Supabase para el proceso de sincronización.");
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { "x-client-info": "licitafoco-sync" } },
  });
}
