/**
 * Capability checks.
 *
 * `can()` lives in `@/contracts` and is the only capability table. This module
 * adds the two shapes callers need: one that returns a refusal (repositories,
 * which must never throw across the read path) and one that throws (server
 * actions, where a thrown refusal is the correct control flow).
 */
import type { AuthContext, Capability, WriteOutcome } from "@/contracts";
import { REFUSAL_REASONS, can, refused } from "@/contracts";

export class NotAuthorizedError extends Error {
  readonly refusedBecause = "NOT_AUTHORIZED" as const;
  constructor(readonly capability: Capability, readonly role: string) {
    super(`NOT_AUTHORIZED: role ${role} lacks capability ${capability}. ${REFUSAL_REASONS.NOT_AUTHORIZED}`);
    this.name = "NotAuthorizedError";
  }
}

/** Repository form: a refusal value, never an exception. */
export function checkCapability<T>(ctx: AuthContext, capability: Capability): WriteOutcome<T> | null {
  if (can(ctx, capability)) return null;
  return refused<T>("NOT_AUTHORIZED", `role ${ctx.role} lacks ${capability}`);
}

/** Server-action form: throws. */
export function requireCapability(ctx: AuthContext, capability: Capability): void {
  if (!can(ctx, capability)) throw new NotAuthorizedError(capability, ctx.role);
}

/** True if the caller holds at least one of these. Used by read paths that several roles share. */
export function canAny(ctx: AuthContext, capabilities: readonly Capability[]): boolean {
  return capabilities.some((c) => can(ctx, c));
}
