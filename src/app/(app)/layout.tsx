/**
 * App-group layout: every operator surface renders inside this shell.
 *
 * TODO(integration) — this layout currently resolves its own context locally so
 * the shell works on a branch where `src/server` does not exist yet. The
 * integration owner should replace `loadShellContext` and `switchRoleAction`
 * with the real thing:
 *
 *   1. `workspaceName` / `displayName` / `role` / `partyId` come from the
 *      AuthContext that `src/server/auth` resolves per request (W1-auth).
 *   2. `writable` comes from `Repositories.writable` — false when no database is
 *      configured (W1-storage). It must not be inferred from an env var here.
 *   3. `switchRoleAction` should call the server-side session switch in
 *      `src/server/auth` rather than writing this cookie directly.
 *
 * The cookie below is a demo affordance ONLY. Switching the selector does not
 * grant a capability: every repository method re-filters by tenant and audience.
 * UI hiding is not authorization, and neither is a cookie.
 */
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { CORPUS_VERSION, ENGINE_VERSION, ROLES, type Role } from "@/contracts";
import { AppShell } from "@/components/ui";

/** The shape this layout needs from `src/server`. Kept local on purpose. */
interface ShellContext {
  readonly workspaceName: string;
  readonly displayName: string;
  readonly role: Role;
  /** False when no database is configured: the deployment is read-only. */
  readonly writable: boolean;
}

const ROLE_COOKIE = "cc_demo_role";

const isRole = (v: string | undefined): v is Role =>
  v !== undefined && (ROLES as readonly string[]).includes(v);

async function loadShellContext(): Promise<ShellContext> {
  const store = await cookies();
  const raw = store.get(ROLE_COOKIE)?.value;
  return {
    workspaceName: "Demo workspace",
    displayName: "Demo operator",
    role: isRole(raw) ? raw : "operator",
    // TODO(integration): read `Repositories.writable`, not this constant.
    writable: false,
  };
}

async function switchRoleAction(formData: FormData): Promise<void> {
  "use server";
  const requested = formData.get("role");
  const value = typeof requested === "string" ? requested : undefined;
  if (!isRole(value)) return;
  const store = await cookies();
  store.set(ROLE_COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/" });
  revalidatePath("/", "layout");
}

export default async function AppGroupLayout({ children }: { children: ReactNode }) {
  const ctx = await loadShellContext();
  return (
    <AppShell
      workspaceName={ctx.workspaceName}
      role={ctx.role}
      displayName={ctx.displayName}
      writable={ctx.writable}
      switchRoleAction={switchRoleAction}
      engineVersion={ENGINE_VERSION}
      corpusVersion={CORPUS_VERSION}
      footer={
        <>
          Simulated corpus. No catalogue is scraped and no platform account is connected.
        </>
      }
    >
      {children}
    </AppShell>
  );
}
