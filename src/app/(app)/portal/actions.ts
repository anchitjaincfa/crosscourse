"use server";
/**
 * Switching audience.
 *
 * A portal whose boundary you cannot cross is a boundary nobody can check, so
 * this page lets you sign in as one of the seeded demo identities and see the
 * projection change. It is a thin wrapper over `switchIdentity` in
 * `src/server/auth`: the only thing a client can name is a seeded user id, an
 * unknown id is refused, and the resulting session cookie is HMAC-signed. The
 * role is never read from a form field, a header or a query string.
 *
 * Switching does NOT grant a capability. Every repository method re-filters by
 * tenant and audience for the new context; the page simply asks the server for
 * a different one.
 */
import { revalidatePath } from "next/cache";
import { switchIdentityAction } from "@/server/auth/actions";

export async function switchAudienceAction(formData: FormData): Promise<void> {
  await switchIdentityAction(formData);
  revalidatePath("/", "layout");
}
