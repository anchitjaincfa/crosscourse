/**
 * App-group layout: every operator surface renders inside this shell.
 *
 * Wired to the real session. The role selector switches a signed session cookie
 * through a server action — it does not, and cannot, grant a capability. Every
 * repository method re-filters by tenant and audience regardless of what the
 * shell displays, because UI hiding is not authorization and neither is a cookie.
 */
import type { ReactNode } from "react";
import { CORPUS_VERSION, ENGINE_VERSION, ROLE_LABEL } from "@/contracts";
import { AppShell } from "@/components/ui";
import { getAuthContext } from "@/server/auth/context";
import { switchIdentityAction } from "@/server/auth/actions";
import { findIdentityByRole } from "@/server/auth/identities";
import { storageIsWritable } from "@/server";
import type { Role } from "@/contracts";

/**
 * The selector posts a role; the session stores an identity. Resolving one to
 * the other HERE means the shell never invents a party id — the identity table
 * owns which party a rights holder or partner actually is.
 */
async function switchRoleAction(formData: FormData): Promise<void> {
  "use server";
  const requested = formData.get("role");
  if (typeof requested !== "string") return;
  const identity = findIdentityByRole(requested as Role);
  if (!identity) return;
  const forwarded = new FormData();
  forwarded.set("userId", identity.userId);
  await switchIdentityAction(forwarded);
}

export default async function AppGroupLayout({ children }: { children: ReactNode }) {
  const ctx = await getAuthContext();
  // Read from storage, never inferred from an env var in the view layer: the
  // banner must say what the repositories will actually do with a write.
  const writable = storageIsWritable();

  return (
    <AppShell
      workspaceName="Crosscourse demo workspace"
      role={ctx.role}
      displayName={`${ctx.displayName} · ${ROLE_LABEL[ctx.role]}`}
      writable={writable}
      switchRoleAction={switchRoleAction}
      engineVersion={ENGINE_VERSION}
      corpusVersion={CORPUS_VERSION}
      footer={
        <>
          Simulated corpus. No catalogue is scraped and no platform account is connected.
          Crosscourse makes no legal, tax or accounting determination.
        </>
      }
    >
      {children}
    </AppShell>
  );
}
