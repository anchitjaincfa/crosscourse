/**
 * Crosscourse — roles, tenancy and audience projection. FROZEN in Wave 0.
 *
 * UI HIDING IS NOT AUTHORIZATION. Every repository method takes an AuthContext
 * and filters by tenant AND audience. A prior build in this codebase's lineage
 * shipped a portal that rendered the full operator projection because the
 * server read a different field than the client sent; that is the specific
 * failure this contract exists to prevent.
 */
import type { PartyId, TenantId, UserId } from "./domain";

export type Role = "operator" | "rights_holder" | "partner";
export const ROLES: readonly Role[] = ["operator", "rights_holder", "partner"];
export const ROLE_LABEL: Readonly<Record<Role, string>> = {
  operator: "Operator",
  rights_holder: "Rights holder",
  partner: "Local partner",
};

export interface AuthContext {
  readonly userId: UserId;
  readonly tenantId: TenantId;
  readonly role: Role;
  /** Set for rights_holder and partner. They may only ever see their own rows. */
  readonly partyId?: PartyId;
  readonly displayName: string;
}

/** What a role is allowed to see. Consulted in the repository layer, not the UI. */
export interface AudienceScope {
  readonly tenantId: TenantId;
  readonly role: Role;
  readonly partyId?: PartyId;
  /** true only for `operator`. Everything else is party-scoped. */
  readonly seesAllParties: boolean;
}

export function audienceScope(ctx: AuthContext): AudienceScope {
  const seesAllParties = ctx.role === "operator";
  if (!seesAllParties && !ctx.partyId) {
    throw new Error(`invariant violated: role ${ctx.role} requires a partyId`);
  }
  return {
    tenantId: ctx.tenantId,
    role: ctx.role,
    partyId: ctx.partyId,
    seesAllParties,
  };
}

export type Capability =
  | "opportunity.read"
  | "opportunity.write"
  | "rights.read"
  | "rights.write"
  | "production.read"
  | "production.write"
  | "partner.read"
  | "partner.write"
  | "ledger.read"
  | "ledger.import"
  | "statement.read.own"
  | "statement.read.all"
  | "payout.approve"
  | "admin.settings";

const OPERATOR_CAPS: readonly Capability[] = [
  "opportunity.read", "opportunity.write",
  "rights.read", "rights.write",
  "production.read", "production.write",
  "partner.read", "partner.write",
  "ledger.read", "ledger.import",
  "statement.read.all", "payout.approve",
  "admin.settings",
];
const RIGHTS_HOLDER_CAPS: readonly Capability[] = ["rights.read", "statement.read.own"];
const PARTNER_CAPS: readonly Capability[] = ["production.read", "statement.read.own"];

export const ROLE_CAPABILITIES: Readonly<Record<Role, readonly Capability[]>> = {
  operator: OPERATOR_CAPS,
  rights_holder: RIGHTS_HOLDER_CAPS,
  partner: PARTNER_CAPS,
};

export function can(ctx: AuthContext, capability: Capability): boolean {
  return ROLE_CAPABILITIES[ctx.role].includes(capability);
}
