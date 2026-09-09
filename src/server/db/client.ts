/**
 * Supabase client factory, scoped to the Crosscourse schema.
 *
 * THERE IS NO SILENT IN-MEMORY FALLBACK. `isDatabaseConfigured()` is the single
 * question the rest of the server asks. When it answers false the repository
 * factory composes the read-only implementation, which REFUSES every write with
 * a visible reason code. A write is never accepted and dropped.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_SCHEMA = "crosscourse";

export interface DatabaseConfig {
  readonly url: string;
  readonly key: string;
  readonly schema: string;
}

type Env = Record<string, string | undefined>;

const processEnv = (): Env =>
  (typeof process === "undefined" ? {} : process.env) as Env;

/** Reads config, or null when either credential is absent or blank. */
export function readDatabaseConfig(env: Env = processEnv()): DatabaseConfig | null {
  const url = env.SUPABASE_URL?.trim();
  const key = env.SUPABASE_KEY?.trim();
  if (!url || !key) return null;
  const schema = env.CROSSCOURSE_DB_SCHEMA?.trim() || DEFAULT_SCHEMA;
  return { url, key, schema };
}

/**
 * The one predicate that decides read-only demo mode. Deliberately does not
 * attempt a connection: a network probe would make every render slow and would
 * turn a transient outage into a silent mode switch.
 */
export function isDatabaseConfigured(env: Env = processEnv()): boolean {
  return readDatabaseConfig(env) !== null;
}

let cached: { config: DatabaseConfig; client: SupabaseClient } | null = null;

/** Returns null (never a stub) when no database is configured. */
export function getDatabaseClient(env: Env = processEnv()): SupabaseClient | null {
  const config = readDatabaseConfig(env);
  if (!config) return null;
  if (
    cached &&
    cached.config.url === config.url &&
    cached.config.key === config.key &&
    cached.config.schema === config.schema
  ) {
    return cached.client;
  }
  // supabase-js parameterises SupabaseClient on the LITERAL schema name, and
  // ours is a runtime string from the environment. Widening the handle once
  // here is better than threading a schema generic through every repository.
  const client = createClient(config.url, config.key, {
    db: { schema: config.schema },
    auth: { persistSession: false, autoRefreshToken: false },
  }) as unknown as SupabaseClient;
  cached = { config, client };
  return client;
}

/** Test seam: drops the memoised client so a changed env is picked up. */
export function resetDatabaseClient(): void {
  cached = null;
}
