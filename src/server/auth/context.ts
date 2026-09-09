/**
 * `getAuthContext()` for server components and server actions.
 *
 * Isolated in its own module because it imports `next/headers`, which only
 * resolves inside a request scope. Every pure piece of session handling lives
 * in `./session` so it can be unit-tested with no Next runtime.
 */
import { cookies } from "next/headers";
import type { AuthContext } from "@/contracts";
import { SESSION_COOKIE, authContextFromCookie } from "./session";
import { DEMO_IDENTITIES, type DemoIdentity, findIdentity } from "./identities";

/** Server-authoritative. The role comes from a signed cookie, never from input. */
export async function getAuthContext(): Promise<AuthContext> {
  const store = await cookies();
  return authContextFromCookie(store.get(SESSION_COOKIE)?.value);
}

/** The identities the role switcher may offer. */
export async function getCurrentIdentity(): Promise<DemoIdentity | null> {
  const ctx = await getAuthContext();
  return findIdentity(ctx.userId);
}

export const availableIdentities = (): readonly DemoIdentity[] => DEMO_IDENTITIES;
