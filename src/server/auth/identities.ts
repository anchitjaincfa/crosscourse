/**
 * The three seeded demo identities.
 *
 * The audience projection is only demonstrable if you can actually be each
 * audience. These are the identities the role switcher offers; the party ids
 * match the canonical fixture so the seeded ledger genuinely names them.
 */
import type { AuthContext, PartyId, Role, TenantId, UserId } from "@/contracts";
import { ROLE_LABEL, asId, canonical } from "@/contracts";

export const DEMO_TENANT_ID = asId<"Tenant">(canonical.CANONICAL_TENANT_ID);

/** The rights holder who takes the producer residual in the canonical sale. */
export const PARTY_RIGHTS_HOLDER = asId<"Party">("pty_rights_holder");
/** The local Brazilian seller who takes the affiliate commission. */
export const PARTY_SELLER_BR = asId<"Party">("pty_seller_br");

export interface DemoIdentity {
  readonly userId: UserId;
  readonly tenantId: TenantId;
  readonly role: Role;
  readonly partyId?: PartyId;
  readonly displayName: string;
  /** Shown in the switcher so the audience difference is legible before you switch. */
  readonly sees: string;
}

export const DEMO_IDENTITIES: readonly DemoIdentity[] = [
  {
    userId: asId<"User">("usr_operator"),
    tenantId: DEMO_TENANT_ID,
    role: "operator",
    displayName: "Dani Alvarez",
    sees: "Every party in the workspace: pipeline, rights, ledger, all statements.",
  },
  {
    userId: asId<"User">("usr_rights_holder"),
    tenantId: DEMO_TENANT_ID,
    role: "rights_holder",
    partyId: PARTY_RIGHTS_HOLDER,
    displayName: "Priya Raman (rights holder)",
    sees: "Only their own rights declarations and their own statement. No ledger, no other party.",
  },
  {
    userId: asId<"User">("usr_seller_br"),
    tenantId: DEMO_TENANT_ID,
    role: "partner",
    partyId: PARTY_SELLER_BR,
    displayName: "Ana Ribeiro (local partner, pt-BR)",
    sees: "Only their own production pipeline and their own statement. No ledger, no other party.",
  },
];

export const DEFAULT_IDENTITY: DemoIdentity = DEMO_IDENTITIES[0]!;

export function findIdentity(userId: string): DemoIdentity | null {
  return DEMO_IDENTITIES.find((i) => i.userId === userId) ?? null;
}

export function findIdentityByRole(role: Role): DemoIdentity | null {
  return DEMO_IDENTITIES.find((i) => i.role === role) ?? null;
}

export function toAuthContext(identity: DemoIdentity): AuthContext {
  return {
    userId: identity.userId,
    tenantId: identity.tenantId,
    role: identity.role,
    partyId: identity.partyId,
    displayName: identity.displayName,
  };
}

export const roleLabel = (role: Role): string => ROLE_LABEL[role];
