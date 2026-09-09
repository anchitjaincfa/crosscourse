/** The real, writable repository set. */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthContext, Repositories } from "@/contracts";
import { buildRepositories } from "../core/factory";
import type { SettlementValidator } from "../../reconciliation-provider";
import { createSupabaseTransport } from "./transport";

export function createSupabaseRepositories(
  ctx: AuthContext,
  client: SupabaseClient,
  validator?: SettlementValidator,
): Repositories {
  return buildRepositories({
    ctx,
    transport: createSupabaseTransport(client),
    writable: true,
    validator,
  });
}
