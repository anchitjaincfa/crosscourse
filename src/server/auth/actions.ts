"use server";
/**
 * The role switcher.
 *
 * Switching audience is a SERVER ACTION that writes a signed cookie. There is
 * deliberately no client-settable role: a build in this codebase's lineage
 * shipped a portal that rendered the operator projection because the server
 * trusted a field the client sent. The only thing a client can do here is name
 * one of the seeded user ids, and an unknown id is refused.
 */
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, sessionCookieFor } from "./session";
import { findIdentity } from "./identities";

export interface SwitchResult {
  readonly ok: boolean;
  readonly userId?: string;
  readonly error?: string;
}

export async function switchIdentity(userId: string): Promise<SwitchResult> {
  const identity = findIdentity(userId);
  if (!identity) return { ok: false, error: `unknown demo identity: ${userId}` };
  const store = await cookies();
  store.set(SESSION_COOKIE, sessionCookieFor(identity.userId), SESSION_COOKIE_OPTIONS);
  return { ok: true, userId: identity.userId };
}

/** Form-action wrapper, so a <form action={...}> works with no client JavaScript. */
export async function switchIdentityAction(formData: FormData): Promise<void> {
  const userId = formData.get("userId");
  if (typeof userId === "string") await switchIdentity(userId);
}

export async function signOut(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
